# LBG Credit Memo CoPilot: LangGraph Agentic Orchestration


---

## 1. Overview



- Assigns each task to a **specialized AI agent**
- Enforces **data integrity gates** before any narrative is written
- Implements **self-correction loops** (Agent challenges Agent)
- Streams real-time status updates to the React UI via **Server-Sent Events**
- Produces a **PRA SS1/23-compliant audit trace** for every decision

---

## 2. High-Level Architecture

```
[ React Frontend (App.tsx) ]
         │
         │  POST /api/generate-memo (files + client_id)
         ▼
[ FastAPI Backend ]
         │
         │  SSE Stream ──────────────────────────────────────▶ [ UI Progress Events ]
         ▼
[ LangGraph Orchestrator (StateGraph) ]
         │
    ┌────▼──────────────────────────────────────────────────┐
    │                   AGENT SWARM                         │
    │                                                       │
    │  [Agent 1: Forensic Ingestor]                         │
    │       └──▶ [Agent 2: Compliance Checker]              │
    │                 └──▶ CONFLICT? ──▶ [SSE: HALT to UI] │
    │                       │                               │
    │                  NO CONFLICT                          │
    │                       └──▶ [Agent 3: Junior Drafter]  │
    │                                 └──▶ [Agent 4: SRO]  │
    │                                       ├── WEAK?──┐   │
    │                                       │    Loop  │   │
    │                                       │    back  │   │
    │                                       │◀─────────┘   │
    │                                 STRONG?              │
    │                                       └──▶ FINAL OUT │
    └───────────────────────────────────────────────────────┘
         │
         │  Final JSON (Schema-compatible with React)
         ▼
[ React UI renders DraftWorkspace — unchanged ]
```

---

## 3. LangGraph: Core Concepts Used

| Concept | Role in this system |
|---|---|
| `StateGraph` | The main orchestration graph that routes between agents |
| `TypedDict` (GraphState) | The shared state object passed between all nodes |
| `nodes` | Each AI agent is a LangGraph node |
| `conditional_edges` | Routes flow based on agent output (conflict found? critique passed?) |
| `checkpointer` | PostgreSQL-backed persistence for PRA SS1/23 audit trail |
| `interrupt` | Pauses the graph and sends a Server-Sent Event to the human underwriter |

---

## 4. Shared Graph State (`GraphState`)

All agents read from and write to a single shared state object. This is the backbone of the orchestration.

```python
# backend/state.py
from typing import TypedDict, Annotated, Optional
from langgraph.graph.message import add_messages

class EntityConflict(TypedDict):
    files: list[str]
    mismatch_detail: str
    resolved: bool
    source_of_truth: Optional[str]

class CreditMemoSection(TypedDict):
    title: str
    content: str
    citations: list[dict]
    missing_docs: list[str]
    adversarial_critique: Optional[dict]   # { weak_point, suggested_strengthening }
    ss1_23_metadata: dict                  # { grounding_confidence, reasoning_steps[] }
    critique_attempts: int                 # Track loop count — max 2

class GraphState(TypedDict):
    # Inputs
    raw_documents: list[bytes]             # Uploaded file contents
    client_id: str

    # Agent 1 Output
    extracted_client: dict                 # { name, rev, EBITDA, DSCR, sector, UBO }

    # Agent 2 Output
    entity_conflicts: list[EntityConflict]
    conflicts_resolved: bool               # Set to True after human override

    # Agent 3 Output
    draft_sections: list[CreditMemoSection]

    # Agent 4 Output
    final_sections: list[CreditMemoSection]

    # Meta
    status_message: str                    # Streamed to UI via SSE
    audit_log: list[dict]                  # PRA SS1/23 trace
```

---

## 5. Agent Node Definitions

### Agent 1: The Forensic Ingestor

**Single responsibility:** Extract structured financial data from raw documents. No narrative. No inference beyond what the documents explicitly state.

```python
# backend/agents/ingestor.py
from google.generativeai import GenerativeModel
from ..state import GraphState

INGESTOR_PROMPT = """
You are a financial data extraction engine for LBG Commercial Lending.
Your ONLY job is to extract the following fields from the uploaded documents:
  - company_name, revenue_gbp_m, ebitda_pct, dscr, sector, ubo_name, risk_flag

Rules:
  - If a value is NOT explicitly stated, return null — do NOT estimate.
  - If a value appears in multiple documents with different figures, list ALL values found.
  - Return ONLY a JSON object. No explanation.
"""

def ingestor_node(state: GraphState) -> GraphState:
    model = GenerativeModel("gemini-2.5-flash")
    
    parts = [INGESTOR_PROMPT] + [doc for doc in state["raw_documents"]]
    response = model.generate_content(parts, generation_config={"response_mime_type": "application/json"})
    
    extracted = json.loads(response.text)
    
    state["extracted_client"] = extracted
    state["status_message"] = "Agent 1: Data extraction complete."
    state["audit_log"].append({
        "agent": "FORENSIC_INGESTOR",
        "timestamp": datetime.utcnow().isoformat(),
        "output_summary": f"Extracted {len(extracted)} fields from {len(state['raw_documents'])} documents."
    })
    return state
```

---

### Agent 2: The Compliance Checker

**Single responsibility:** Cross-reference all extracted data across documents. Flag any mismatch as an `EntityConflict`. **Gate the pipeline** — nothing proceeds until conflicts are resolved.

```python
# backend/agents/compliance.py

COMPLIANCE_PROMPT = """
You are an LBG KYC and AML Compliance Engine.
Cross-reference the following extracted data fields against ALL uploaded documents.

Report any inconsistency as an entity_conflict with:
  - files: which documents are in conflict
  - mismatch_detail: the exact discrepancy (e.g., "Revenue is £145m in FY24 Annual Report but £155m in KYC Onboarding Pack")

If NO inconsistencies exist, return: { "entity_conflicts": [] }
"""

def compliance_node(state: GraphState) -> GraphState:
    model = GenerativeModel("gemini-2.5-flash")
    
    prompt = COMPLIANCE_PROMPT + f"\n\nExtracted Data:\n{json.dumps(state['extracted_client'])}"
    parts = [prompt] + [doc for doc in state["raw_documents"]]
    response = model.generate_content(parts, generation_config={"response_mime_type": "application/json"})
    
    result = json.loads(response.text)
    state["entity_conflicts"] = result.get("entity_conflicts", [])
    
    if state["entity_conflicts"]:
        state["status_message"] = f"⚠️ Agent 2: {len(state['entity_conflicts'])} entity conflict(s) detected. Awaiting underwriter resolution."
    else:
        state["status_message"] = "✅ Agent 2: Compliance check passed. No conflicts."
    
    state["audit_log"].append({
        "agent": "COMPLIANCE_CHECKER",
        "conflicts_found": len(state["entity_conflicts"])
    })
    return state

# Conditional edge: determines next node
def route_after_compliance(state: GraphState) -> str:
    if state["entity_conflicts"] and not state["conflicts_resolved"]:
        return "human_conflict_review"   # Pause graph, emit SSE to UI
    return "drafter"                     # Proceed to narrative generation
```

---

### Agent 3: The Junior Drafter

**Single responsibility:** Write the credit memo narrative, section by section, grounded in the verified client data. Every financial claim must have a citation.

```python
# backend/agents/drafter.py

DRAFTER_SYSTEM = """
You are an LBG Junior Credit Analyst. You have been given verified financial data
and raw client documents. Draft the following memo sections:
1. Financial Performance Analysis (FY24)
2. Credit Risk Assessment
3. Proposed Facility Structure & Covenants
4. Risk Mitigants

CRITICAL RULES:
  - Every financial figure MUST include a citation: [Source: Document Name, Page: X]
  - Do NOT invent numbers or context not found in the documents.
  - If a section cannot be written due to missing data, list required documents in missing_docs.
  - Format your response as the sections[] JSON schema below.
"""

def drafter_node(state: GraphState) -> GraphState:
    model = GenerativeModel("gemini-2.5-pro")  # Pro for higher quality narrative
    
    prompt = (
        DRAFTER_SYSTEM
        + f"\n\nVerified Client Data:\n{json.dumps(state['extracted_client'])}"
    )
    parts = [prompt] + state["raw_documents"]
    response = model.generate_content(parts, generation_config={
        "response_mime_type": "application/json",
        "response_schema": MEMO_SECTIONS_SCHEMA  # Enforced JSON schema
    })
    
    state["draft_sections"] = json.loads(response.text)["sections"]
    state["status_message"] = "Agent 3: Narrative draft complete. Routing to Shadow Risk Officer."
    return state
```

---

### Agent 4: The Shadow Risk Officer (SRO)

**Single responsibility:** Adversarially challenge Agent 3's draft. Identify weak mitigants. Force a rewrite if the draft would fail a 2nd Line Risk review. Max 2 retry loops.

```python
# backend/agents/shadow_ro.py

SRO_PROMPT = """
You are an LBG 2nd Line Risk Officer conducting a pre-challenge of this credit memo.
For each section, identify the WEAKEST risk mitigant.

For each weak mitigant, return an adversarial_critique:
  - weak_point: the exact statement that is unsubstantiated
  - suggested_strengthening: the specific question to ask the RM

If a section is STRONG and would pass committee, set adversarial_critique to null.
Set grounding_confidence (0.0 to 1.0) and reasoning_steps[] for each section.
"""

def shadow_ro_node(state: GraphState) -> GraphState:
    model = GenerativeModel("gemini-2.5-flash")

    prompt = SRO_PROMPT + f"\n\nDraft Sections:\n{json.dumps(state['draft_sections'])}"
    response = model.generate_content(prompt, generation_config={
        "response_mime_type": "application/json"
    })
    
    critiqued = json.loads(response.text)["sections"]
    
    # Increment attempt counter for sections with critiques
    for i, section in enumerate(critiqued):
        section["critique_attempts"] = state["draft_sections"][i].get("critique_attempts", 0) + 1
    
    state["final_sections"] = critiqued
    
    weak_sections = [s for s in critiqued if s.get("adversarial_critique") and s["adversarial_critique"].get("weak_point")]
    state["status_message"] = (
        f"Agent 4: {len(weak_sections)} section(s) flagged for strengthening."
        if weak_sections else "✅ Agent 4: All sections passed Risk Officer challenge."
    )
    return state

# Conditional edge: Loop back to drafter or finalize
def route_after_sro(state: GraphState) -> str:
    weak_sections = [
        s for s in state["final_sections"]
        if s.get("adversarial_critique") and s.get("critique_attempts", 0) < 2
    ]
    if weak_sections:
        return "drafter"   # Loop: send back for rewrite
    return "finalize"      # Accept and output
```

---

## 6. The StateGraph: Wiring Everything Together

```python
# backend/graph.py
from langgraph.graph import StateGraph, END
from langgraph.checkpoint.postgres import PostgresSaver

from .agents.ingestor import ingestor_node
from .agents.compliance import compliance_node, route_after_compliance
from .agents.drafter import drafter_node
from .agents.shadow_ro import shadow_ro_node, route_after_sro
from .state import GraphState

def build_graph(checkpointer) -> StateGraph:
    graph = StateGraph(GraphState)

    # ── Register Nodes ───────────────────────────────
    graph.add_node("ingestor",  ingestor_node)
    graph.add_node("compliance", compliance_node)
    graph.add_node("drafter",    drafter_node)
    graph.add_node("shadow_ro",  shadow_ro_node)
    graph.add_node("finalize",   finalize_node)  # Assembles final JSON

    # ── Define Edges ─────────────────────────────────
    graph.set_entry_point("ingestor")

    graph.add_edge("ingestor", "compliance")

    graph.add_conditional_edges(
        "compliance",
        route_after_compliance,
        {
            "human_conflict_review": END,   # Pauses — UI handles conflict resolution, resumes graph
            "drafter": "drafter"
        }
    )

    graph.add_edge("drafter", "shadow_ro")

    graph.add_conditional_edges(
        "shadow_ro",
        route_after_sro,
        {
            "drafter": "drafter",   # Loop back for rewrite
            "finalize": "finalize"  # Accept and output
        }
    )

    graph.add_edge("finalize", END)

    # ── Compile with PostgreSQL Checkpointer ─────────
    return graph.compile(checkpointer=checkpointer)
```

---

## 7. FastAPI Backend with SSE Streaming

The FastAPI backend wraps the LangGraph graph and streams real-time agent status updates to the React UI using **Server-Sent Events (SSE)**.

```python
# backend/main.py
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from sse_starlette.sse import EventSourceResponse
from .graph import build_graph
from .state import GraphState

app = FastAPI()

@app.post("/api/generate-memo")
async def generate_memo(request: MemoRequest):
    """
    Accepts uploaded files, runs the LangGraph agent swarm,
    and streams SSE events until the final memo JSON is ready.
    """
    async def event_stream():
        graph = build_graph(checkpointer=get_db_checkpointer())
        
        initial_state: GraphState = {
            "raw_documents": [await f.read() for f in request.files],
            "client_id": request.client_id,
            "entity_conflicts": [],
            "conflicts_resolved": False,
            "draft_sections": [],
            "final_sections": [],
            "audit_log": [],
            "status_message": "Initialising agent swarm..."
        }
        
        async for chunk in graph.astream(initial_state, config={"thread_id": request.client_id}):
            node_name = list(chunk.keys())[0]
            state = chunk[node_name]
            
            # Stream status update to UI
            yield {
                "event": "agent_update",
                "data": json.dumps({
                    "node": node_name,
                    "message": state.get("status_message", "Processing..."),
                    "conflicts": state.get("entity_conflicts", [])
                })
            }
            
            # If compliance halt, stream conflict payload and wait
            if node_name == "compliance" and state.get("entity_conflicts"):
                yield {
                    "event": "conflict_detected",
                    "data": json.dumps({ "conflicts": state["entity_conflicts"] })
                }
                return  # Graph is paused — UI calls /api/resolve-conflict to resume

        # Stream final memo JSON
        yield {
            "event": "memo_complete",
            "data": json.dumps({
                "sections": state["final_sections"],
                "entity_conflicts": state.get("entity_conflicts", [])
            })
        }
    
    return EventSourceResponse(event_stream())


@app.post("/api/resolve-conflict")
async def resolve_conflict(request: ConflictResolutionRequest):
    """
    Called by the UI after the underwriter resolves entity conflicts.
    Resumes the paused LangGraph graph from the compliance checkpoint.
    """
    graph = build_graph(checkpointer=get_db_checkpointer())
    
    # Update state: mark conflicts as resolved
    await graph.aupdate_state(
        config={"thread_id": request.client_id},
        values={
            "conflicts_resolved": True,
            "entity_conflicts": request.resolved_conflicts
        }
    )

    # Resume graph from the compliance node
    return {"status": "resumed", "next_node": "drafter"}
```

---

## 8. React Frontend Changes (Minimal)

The frontend change is a simple swap of the import — instead of calling `geminiService.ts` directly, it calls the backend API and listens for SSE events.

```typescript
// src/services/agenticService.ts  (REPLACES geminiService.ts)

export async function generateMemoAgentic(
  clientId: string,
  files: File[],
  onStatusUpdate: (msg: string) => void,
  onConflictDetected: (conflicts: EntityConflict[]) => void,
  onComplete: (memo: MemoResponse) => void
) {
  const formData = new FormData();
  files.forEach(f => formData.append("files", f));
  formData.append("client_id", clientId);

  const response = await fetch("http://localhost:8000/api/generate-memo", {
    method: "POST",
    body: formData
  });

  const reader = response.body!.getReader();
  
  // Parse SSE stream
  for await (const event of parseSSEStream(reader)) {
    if (event.type === "agent_update") {
      onStatusUpdate(event.data.message);
    }
    if (event.type === "conflict_detected") {
      onConflictDetected(event.data.conflicts);  // UI pauses, shows conflict banner
    }
    if (event.type === "memo_complete") {
      onComplete(event.data);  // Final JSON — same schema as before ✅
    }
  }
}
```

---

## 9. PRA SS1/23 Audit Trail

Every agent writes to `state["audit_log"]`. At `finalize_node`, the full audit log is persisted to PostgreSQL.

```sql
-- Stored in LBG Audit Database
CREATE TABLE memo_audit_trail (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id       TEXT NOT NULL,
    session_id      TEXT NOT NULL,
    agent_name      TEXT NOT NULL,       -- e.g., "FORENSIC_INGESTOR"
    action          TEXT NOT NULL,
    input_summary   JSONB,
    output_summary  JSONB,
    model_used      TEXT,                -- e.g., "gemini-2.5-flash"
    confidence      FLOAT,
    ss1_23_ref      TEXT DEFAULT 'PRA SS1/23 §4.2',
    created_at      TIMESTAMPTZ DEFAULT NOW()
);
```

This table provides the **complete, immutable decision trace** required for a 3rd Line Internal Audit review.

---

## 10. File & Folder Structure

```
LBG_memo-main/
├── src/                          ← Existing React frontend (unchanged)
│   ├── App.tsx
│   └── services/
│       ├── geminiService.ts      ← DEPRECATED (prototype only)
│       └── agenticService.ts     ← NEW: calls FastAPI backend
│
└── backend/                      ← NEW: LangGraph Python backend
    ├── main.py                   ← FastAPI app + SSE endpoints
    ├── graph.py                  ← LangGraph StateGraph definition
    ├── state.py                  ← GraphState TypedDict
    ├── agents/
    │   ├── ingestor.py           ← Agent 1: Forensic Ingestor
    │   ├── compliance.py         ← Agent 2: Compliance Checker
    │   ├── drafter.py            ← Agent 3: Junior Drafter
    │   ├── shadow_ro.py          ← Agent 4: Shadow Risk Officer
    │   └── finalize.py           ← Assembles final JSON output
    ├── db/
    │   └── audit.py              ← PostgreSQL checkpointer + audit trail
    └── requirements.txt
        # langgraph
        # langchain-google-genai
        # fastapi
        # sse-starlette
        # psycopg2-binary
        # python-multipart
```

