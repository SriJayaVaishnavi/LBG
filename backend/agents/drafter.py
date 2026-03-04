"""
Agent 3: Junior Drafter (Quota Optimized)
Writes the credit memo narrative sections using text context provided by Agent 1.
No longer re-reads raw document files.
"""
import json
from datetime import datetime
from pydantic import BaseModel, Field
from typing import List, Optional
from ..state import GraphState

class CitationModel(BaseModel):
    text: str = Field(description="The financial claim or fact")
    source: str = Field(description="Source document name")
    page: int = Field(description="Page number")

class SS123MetadataModel(BaseModel):
    grounding_confidence: float = Field(description="Confidence value 0.0-1.0")
    reasoning_steps: List[str] = Field(description="Analytical steps taken")

class SectionModel(BaseModel):
    title: str = Field(description="The section title")
    content: str = Field(description="The detailed narrative, at least 2 substantive paragraphs")
    citations: List[CitationModel]
    missingDocs: List[str] = Field(description="List of documents needed but missing")
    ss1_23_metadata: SS123MetadataModel

class DraftNarrativeResponse(BaseModel):
    sections: List[SectionModel]

DRAFTER_SYSTEM = """You are an LBG Junior Credit Analyst. 
Draft exactly 4 credit memo sections based on the 'Verified Client Data' and 'Document Context' fields.
1. Financial Performance Analysis FY24
2. Credit Risk Assessment  
3. Proposed Facility Structure & Covenants
4. Risk Mitigants

CRITICAL WRITING RULES:
- Do NOT manually type [1], [2], or other bracketed citations into the 'content' string. 
- Citations are handled separately in the 'citations' JSON field.
- Ensure 'content' is flowing, professional prose (at least 2 substantive paragraphs per section).
- Use professional LBG terminology.
- Use ONLY the provided context. Do NOT invent numbers."""


def drafter_node(state: GraphState) -> GraphState:
    """Agent 3: Draft narrative using cached context."""
    try:
        import os
        from google import genai
        from google.genai import types

        api_key = os.environ.get("GEMINI_API_KEY", "")
        client = genai.Client(api_key=api_key)

        # 1. LOW TOKEN CONTEXT (Text only)
        drafter_context = f"Verified Client Data:\n{json.dumps(state['extracted_client'], indent=2)}\n\nDocument Context:\n{state['document_text']}"
        
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=drafter_context,
            config=types.GenerateContentConfig(
                system_instruction=DRAFTER_SYSTEM,
                response_mime_type="application/json",
                response_schema=DraftNarrativeResponse,
            )
        )

        parsed_response = response.parsed
        sections = parsed_response.sections

        normalised = [{"title": s.title, "content": s.content, "citations": [c.model_dump() for c in s.citations], "missingDocs": s.missingDocs, "adversarial_critique": {"weak_point": "Awaiting risk challenge...", "suggested_strengthening": "..."}, "ss1_23_metadata": s.ss1_23_metadata.model_dump(), "critique_attempts": 0} for s in sections]

        state["draft_sections"] = normalised
        state["status_message"] = f"✅ Agent 3 (Junior Drafter): Prepared {len(normalised)} sections using low-token context. Strengthening starting..."
        state["agent_statuses"] = state.get("agent_statuses", []) + [state["status_message"]]
        state["audit_log"] = state.get("audit_log", []) + [{ "agent": "JUNIOR_DRAFTER", "timestamp": datetime.utcnow().isoformat(), "action": "DRAFT_COMPLETE_LOW_TOKEN"}]

    except Exception as e:
        state["error"] = str(e)
        state["draft_sections"] = [{"title": "⚠️ Drafting Issue", "content": str(e), "citations": [], "missingDocs": [], "adversarial_critique": None, "ss1_23_metadata": {"grounding_confidence": 0, "reasoning_steps": [str(e)[:200]]}, "critique_attempts": 0}]

    return state
