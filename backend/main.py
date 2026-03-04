"""
FastAPI backend for the LBG Credit Memo CoPilot.
Wraps the LangGraph agent swarm and streams real-time status via Server-Sent Events.

Endpoints:
  POST /api/generate-memo      — Upload files, run agents, stream SSE events
  POST /api/resolve-conflict   — Resume paused graph after conflict resolution
  GET  /api/health             — Health check

Run with:
  cd backend
  uvicorn main:app --reload --port 8000
"""

import json
import uuid
import os
import asyncio
from typing import Optional
from datetime import datetime

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env.local"))
load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))

from .graph import build_graph
from .state import GraphState

app = FastAPI(title="LBG Credit Memo CoPilot — Agentic Backend", version="1.0.0")

# Allow requests from the Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3001", "http://localhost:5173", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store for paused graphs (conflict halt)
# In production this would be a Redis/PostgreSQL checkpointer
_sessions: dict[str, dict] = {}


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "LBG Agentic Backend", "timestamp": datetime.utcnow().isoformat()}


@app.post("/api/generate-memo")
async def generate_memo(
    files: list[UploadFile] = File(...),
    client_id: Optional[str] = Form(None)
):
    """
    Upload client pack files; runs the LangGraph agent swarm and streams SSE events.

    SSE event types:
      agent_update      — status message from an agent node
      conflict_detected — entity conflicts found; UI must resolve before continuing
      memo_complete     — final JSON payload (same schema as geminiService.ts output)
      error             — non-recoverable error
    """
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded")

    session_id = client_id or str(uuid.uuid4())

    # Read all file bytes eagerly (before streaming starts)
    raw_docs = []
    file_names = []
    for f in files:
        raw_docs.append(await f.read())
        file_names.append(f.filename or "document.txt")

    initial_state: GraphState = {
        "raw_documents": raw_docs,
        "file_names": file_names,
        "client_id": session_id,
        "extracted_client": {},
        "entity_conflicts": [],
        "conflicts_resolved": False,
        "draft_sections": [],
        "final_sections": [],
        "status_message": "Initialising LangGraph agent swarm...",
        "agent_statuses": [],
        "audit_log": [],
        "error": None,
    }

    async def event_stream():
        yield {
            "event": "agent_update",
            "data": json.dumps({"message": "🚀 Orchestrator: Launching agent swarm...", "node": "orchestrator"})
        }

        try:
            graph = build_graph()

            # Run graph synchronously in executor to avoid blocking the event loop
            loop = asyncio.get_event_loop()

            # We need to stream intermediate state — use astream
            final_state = initial_state.copy()

            async for chunk in graph.astream(initial_state):
                node_name = list(chunk.keys())[0]
                node_state = chunk[node_name]

                if isinstance(node_state, dict):
                    final_state.update(node_state)

                    # Stream status update
                    msg = node_state.get("status_message", f"Processing node: {node_name}")
                    yield {
                        "event": "agent_update",
                        "data": json.dumps({
                            "node": node_name,
                            "message": msg,
                            "agent_statuses": node_state.get("agent_statuses", [])
                        })
                    }

                    # Check for conflict halt
                    conflicts = node_state.get("entity_conflicts", [])
                    unresolved = [c for c in conflicts if not c.get("resolved", False)]
                    if node_name == "compliance" and unresolved and not node_state.get("conflicts_resolved", False):
                        # Save state for resumption
                        _sessions[session_id] = {
                            "state": final_state,
                            "raw_docs": raw_docs,
                            "file_names": file_names
                        }
                        yield {
                            "event": "conflict_detected",
                            "data": json.dumps({
                                "session_id": session_id,
                                "conflicts": conflicts,
                                "extracted_client": node_state.get("extracted_client", {})
                            })
                        }
                        return  # Pause — wait for /api/resolve-conflict

                # Small yield to keep stream alive
                await asyncio.sleep(0)

            # Stream final memo
            sections = final_state.get("final_sections") or final_state.get("draft_sections", [])
            entity_conflicts = final_state.get("entity_conflicts", [])

            yield {
                "event": "memo_complete",
                "data": json.dumps({
                    "sections": sections,
                    "entity_conflicts": entity_conflicts,
                    "extracted_client": final_state.get("extracted_client", {}),
                    "agent_statuses": final_state.get("agent_statuses", []),
                    "audit_log": final_state.get("audit_log", [])
                })
            }

        except Exception as e:
            yield {
                "event": "error",
                "data": json.dumps({"message": str(e)})
            }

    return EventSourceResponse(event_stream())


class ConflictResolution(BaseModel):
    session_id: str
    resolved_conflicts: list[dict]


@app.post("/api/resolve-conflict")
async def resolve_conflict(body: ConflictResolution):
    """
    Called by the UI after the underwriter resolves entity conflicts.
    Resumes the paused agent swarm from the compliance checkpoint.
    """
    session = _sessions.get(body.session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{body.session_id}' not found or already completed.")

    # Restore and update state
    state: GraphState = session["state"]
    state["entity_conflicts"] = body.resolved_conflicts
    state["conflicts_resolved"] = True

    async def resume_stream():
        yield {
            "event": "agent_update",
            "data": json.dumps({"node": "orchestrator", "message": "✅ Conflict resolved. Resuming from Agent 3 (Junior Drafter)..."})
        }

        try:
            graph = build_graph()

            # Resume from drafter node (skip ingestor + compliance)
            # Build a reduced graph that starts at drafter
            from .agents.drafter import drafter_node
            from .agents.shadow_ro import shadow_ro_node, route_after_sro
            from .agents.finalize import finalize_node
            from langgraph.graph import StateGraph, END

            resume_graph_def = StateGraph(GraphState)
            resume_graph_def.add_node("drafter", drafter_node)
            resume_graph_def.add_node("shadow_ro", shadow_ro_node)
            resume_graph_def.add_node("finalize", finalize_node)
            resume_graph_def.set_entry_point("drafter")
            resume_graph_def.add_edge("drafter", "shadow_ro")
            resume_graph_def.add_conditional_edges("shadow_ro", route_after_sro, {"drafter": "drafter", "finalize": "finalize"})
            resume_graph_def.add_edge("finalize", END)
            resume_graph = resume_graph_def.compile()

            final_state = state.copy()

            async for chunk in resume_graph.astream(state):
                node_name = list(chunk.keys())[0]
                node_state = chunk[node_name]

                if isinstance(node_state, dict):
                    final_state.update(node_state)
                    msg = node_state.get("status_message", f"Processing: {node_name}")
                    yield {
                        "event": "agent_update",
                        "data": json.dumps({"node": node_name, "message": msg})
                    }

                await asyncio.sleep(0)

            # Clean up session
            _sessions.pop(body.session_id, None)

            sections = final_state.get("final_sections") or final_state.get("draft_sections", [])
            yield {
                "event": "memo_complete",
                "data": json.dumps({
                    "sections": sections,
                    "entity_conflicts": final_state.get("entity_conflicts", []),
                    "extracted_client": final_state.get("extracted_client", {}),
                    "agent_statuses": final_state.get("agent_statuses", []),
                    "audit_log": final_state.get("audit_log", [])
                })
            }

        except Exception as e:
            yield {
                "event": "error",
                "data": json.dumps({"message": str(e)})
            }

    return EventSourceResponse(resume_stream())
