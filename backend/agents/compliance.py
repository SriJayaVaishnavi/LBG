"""
Agent 2: Compliance Checker (Quota Optimized)
No longer reads raw PDFs — works ONLY from the document_text string extracted by Agent 1.
"""
import json
from datetime import datetime
from pydantic import BaseModel, Field
from typing import List, Optional
from ..state import GraphState

class EntityConflict(BaseModel):
    files: List[str] = Field(description="Conflicting doc names")
    mismatch_detail: str = Field(description="Exact discrepancy detail")

class ComplianceCheckResponse(BaseModel):
    entity_conflicts: List[EntityConflict]

COMPLIANCE_SYSTEM = """You are an LBG Compliance Engine.
Compare the 'Extracted Data' against the 'Document Summary'.
Identify mismatches in figures, names, sector or dscr.
Return an empty array if NO conflicts exist."""


def compliance_node(state: GraphState) -> GraphState:
    """Agent 2: Low-token check (no raw files)."""
    try:
        import os
        from google import genai
        from google.genai import types

        api_key = os.environ.get("GEMINI_API_KEY", "")
        client = genai.Client(api_key=api_key)

        # 1. LOW TOKEN PROMPT (Text only)
        review_context = f"Extracted Data:\n{json.dumps(state['extracted_client'], indent=2)}\n\nDocument Summary:\n{state['document_text']}"
        
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=review_context,
            config=types.GenerateContentConfig(
                system_instruction=COMPLIANCE_SYSTEM,
                response_mime_type="application/json",
                response_schema=ComplianceCheckResponse,
            )
        )

        raw_conflicts = response.parsed.entity_conflicts
        conflicts = [{"files": c.files, "mismatch_detail": c.mismatch_detail, "resolved": False, "source_of_truth": None} for c in raw_conflicts]

        state["entity_conflicts"] = conflicts
        state["status_message"] = f"✅ Agent 2 (Compliance): Fast-check complete. {len(conflicts)} discrepancies."
        state["agent_statuses"] = state.get("agent_statuses", []) + [state["status_message"]]
        state["audit_log"] = state.get("audit_log", []) + [{"agent": "COMPLIANCE_CHECKER", "timestamp": datetime.utcnow().isoformat(), "action": "LOW_TOKEN_CHECK"}]

    except Exception as e:
        state["error"] = str(e)
        state["entity_conflicts"] = []

    return state

def route_after_compliance(state: GraphState) -> str:
    """Restored to original flow: Conflicts do NOT halt the initial draft."""
    return "drafter"
