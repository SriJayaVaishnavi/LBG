"""
Shared LangGraph state definition for the LBG Credit Memo CoPilot Agent Swarm.
All agents read from and write to this TypedDict.
"""
from typing import TypedDict, Optional, Any


class EntityConflict(TypedDict):
    files: list[str]
    mismatch_detail: str
    resolved: bool
    source_of_truth: Optional[str]


class Citation(TypedDict):
    text: str
    source: str
    page: int


class AdversarialCritique(TypedDict):
    weak_point: str
    suggested_strengthening: str


class SS123Metadata(TypedDict):
    grounding_confidence: float
    reasoning_steps: list[str]


class CreditMemoSection(TypedDict):
    title: str
    content: str
    citations: list[Citation]
    missingDocs: list[str]
    adversarial_critique: Optional[AdversarialCritique]
    ss1_23_metadata: Optional[SS123Metadata]
    critique_attempts: int  # Track SRO loop count (max 2)


class GraphState(TypedDict):
    # --- Inputs ---
    raw_documents: list[bytes]       # Raw uploaded file bytes
    file_names: list[str]            # Original filenames for citation
    client_id: str                   # Unique session identifier

    # --- Agent 1 Output ---
    extracted_client: dict           # { name, rev, ebitda, dscr, sector, riskFlag, riskReason }

    # --- Agent 2 Output ---
    entity_conflicts: list[EntityConflict]
    conflicts_resolved: bool         # True once underwriter resolves via /api/resolve-conflict

    # --- Agent 3 Output ---
    draft_sections: list[CreditMemoSection]

    # Optimization: Cached text to save tokens in downstream agents
    document_text: str

    # --- Agent 4 Output ---
    final_sections: list[CreditMemoSection]

    # --- Meta ---
    status_message: str              # Streamed to UI via SSE
    agent_statuses: list[str]        # Running log of all agent status messages
    audit_log: list[dict]            # PRA SS1/23 immutable trace
    error: Optional[str]             # Non-fatal error info
