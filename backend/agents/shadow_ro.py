"""
Agent 4: Shadow Risk Officer (SRO)
Adversarially challenges the credit memo draft.
Optimized for tokens using Pydantic schemas and system instructions.
"""
import json
from datetime import datetime
from pydantic import BaseModel, Field
from typing import List, Optional
from ..state import GraphState

class AdverseCritiqueModel(BaseModel):
    weak_point: Optional[str] = Field(description="The specific unsubstantiated statement found")
    suggested_strengthening: Optional[str] = Field(description="Concrete follow-up question for the Analyst")

class CitationModel(BaseModel):
    text: str
    source: str
    page: int

class SS123MetadataModel(BaseModel):
    grounding_confidence: float
    reasoning_steps: List[str]

class SectionCritique(BaseModel):
    index: int = Field(description="The 0-based index of the section being critiqued")
    adversarial_critique: AdverseCritiqueModel = Field(description="The specific adversarial challenge for this section")

class CritiquedDraftResponse(BaseModel):
    critiques: List[SectionCritique]

SRO_SYSTEM = """You are an LBG 2nd Line Risk Officer — an adversarial peer reviewer. 
Your ONLY goal is to find 'weak spots' in the 1st Line credit memo.
Identify exactly ONE 'weak mitigant' or unsubstantiated claim in EVERY section that isn't absolutely perfect. 

CRITIQUE CRITERIA:
1. Vagueness: If it says "strong performance" without citing a specific ratio.
2. Unquantified Mitigants: If it says "Risk is mitigated by experience" without proving it.
3. Logical Gaps: If it ignores a high sector risk.

If a section is weak → populate weak_point and suggested_strengthening.
Be skeptical. Do NOT be helpful. Be the 'Shadow Risk Officer' that would reject this at committee."""


def shadow_ro_node(state: GraphState) -> GraphState:
    """Agent 4: Adversarially critique the drafted sections with schema enforcement."""
    try:
        import os
        from google import genai
        from google.genai import types

        # Use a dedicated SRO API Key if provided, otherwise fallback to primary
        api_key = os.environ.get("SRO_GEMINI_API_KEY") or os.environ.get("GEMINI_API_KEY", "")
        client = genai.Client(api_key=api_key)

        # 1. OPTIMIZED INPUT: Send only titles and content (Strip citations/metadata to save tokens)
        minimal_input = [
            {"index": i, "title": s["title"], "content": s["content"]} 
            for i, s in enumerate(state["draft_sections"])
        ]
        
        prompt = f"Critique these draft sections:\n{json.dumps(minimal_input, indent=2)}"

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=SRO_SYSTEM,
                response_mime_type="application/json",
                response_schema=CritiquedDraftResponse,
            )
        )

        # 2. OPTIMIZED OUTPUT: Map critiques back to their original sections
        parsed_response = response.parsed
        critique_map = {c.index: c.adversarial_critique.model_dump() for c in parsed_response.critiques}

        normalised = []
        for i, s in enumerate(state["draft_sections"]):
            critique = critique_map.get(i)
            normalised.append({
                **s,
                "adversarial_critique": critique,
                "critique_attempts": s.get("critique_attempts", 0) + 1
            })

        weak_count = sum(1 for s in normalised
                         if s.get("adversarial_critique") and s["adversarial_critique"].get("weak_point"))

        state["final_sections"] = normalised
        state["status_message"] = (
            f"🔍 Agent 4 (Shadow Risk Officer): {weak_count} risk gaps flagged. Strengthening draft."
            if weak_count else
            "✅ Agent 4 (Shadow Risk Officer): All sections passed adversarial challenge."
        )
        state["agent_statuses"] = state.get("agent_statuses", []) + [state["status_message"]]
        state["audit_log"] = state.get("audit_log", []) + [{
            "agent": "SHADOW_RISK_OFFICER",
            "timestamp": datetime.utcnow().isoformat(),
            "action": "CRITIQUE_COMPLETE_OPTIMIZED",
            "sections_flagged": weak_count
        }]

    except Exception as e:
        state["error"] = str(e)
        state["error"] = str(e)
        state["final_sections"] = [
            {**s, "adversarial_critique": {"weak_point": f"Risk Critique Error: {str(e)[:100]}", "suggested_strengthening": "Please retry generation."}}
            for s in state.get("draft_sections", [])
        ]
        state["status_message"] = f"⚠️ Agent 4: Risk critique failed — {str(e)[:80]}"
        state["agent_statuses"] = state.get("agent_statuses", []) + [state["status_message"]]

    return state


def route_after_sro(state: GraphState) -> str:
    """
    Modified for Human-in-the-Loop: 
    Instead of the AI fixing its own weak points, we present them to the Underwriter 
    for manual override or acceptance in the UI.
    """
    return "finalize"
