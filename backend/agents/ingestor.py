"""
Agent 1: Forensic Ingestor (Token Optimized)
Extracts structured financial data AND a full document summary/text
for all downstream agents to use — avoiding multiple raw file reads.
"""
import json
from datetime import datetime
from pydantic import BaseModel, Field
from ..state import GraphState

class IngestorOutput(BaseModel):
    name: str = Field(description="Company or client name")
    rev: float = Field(description="Annual revenue in GBP millions")
    ebitda: float = Field(description="EBITDA margin as a percentage")
    dscr: float = Field(description="Debt Service Coverage Ratio")
    sector: str = Field(description="Business sector")
    riskFlag: str = Field(description="'Red', 'Amber', or 'Green'")
    riskReason: str = Field(description="Rationale for the risk flag")
    full_document_text: str = Field(description="Comprehensive text extraction of ALL key data from the source files.")

INGESTOR_SYSTEM = """You are an LBG Forensic Data Extractor.
1. Extract structured financial metrics.
2. Provide a 'full_document_text' field that contains a narrative copy of ALL key figures, 
   dates and context from the files so downstream agents can work from it WITHOUT needing 
   the original raw files again. This Saves Tokens."""


def ingestor_node(state: GraphState) -> GraphState:
    """Agent 1: Extract data AND full-text context."""
    try:
        import os
        from google import genai
        from google.genai import types

        api_key = os.environ.get("GEMINI_API_KEY", "")
        client = genai.Client(api_key=api_key)

        # 1. READ RAW FILES ONCE (The high-token call)
        parts = []
        for i, doc_bytes in enumerate(state["raw_documents"]):
            fname = state["file_names"][i] if i < len(state["file_names"]) else f"doc_{i}"
            ext = fname.rsplit(".", 1)[-1].lower() if "." in fname else "txt"
            mime_map = {"pdf": "application/pdf", "txt": "text/plain", "png": "image/png", "jpg": "image/jpeg"}
            mime = mime_map.get(ext, "text/plain")
            parts.append(types.Part.from_bytes(data=doc_bytes, mime_type=mime))

        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=parts,
            config=types.GenerateContentConfig(
                system_instruction=INGESTOR_SYSTEM,
                response_mime_type="application/json",
                response_schema=IngestorOutput,
            )
        )

        # 2. CACHE TEXT IN STATE
        out = response.parsed
        state["extracted_client"] = {
            "name": out.name, "rev": out.rev, "ebitda": out.ebitda,
            "dscr": out.dscr, "sector": out.sector, 
            "riskFlag": out.riskFlag, "riskReason": out.riskReason
        }
        state["document_text"] = out.full_document_text

        state["status_message"] = f"✅ Agent 1 (Ingestor): Context extracted for {out.name}. Downstream agents now running in 'Low Token' mode."
        state["agent_statuses"] = state.get("agent_statuses", []) + [state["status_message"]]
        state["audit_log"] = state.get("audit_log", []) + [{
            "agent": "FORENSIC_INGESTOR",
            "timestamp": datetime.utcnow().isoformat(),
            "action": "CONTEXT_EXTRACTED_ONCE",
            "text_length": len(out.full_document_text)
        }]

    except Exception as e:
        state["error"] = str(e)
        state["document_text"] = "Error extracting document context."
        state["extracted_client"] = {"name": "Unknown", "rev":0, "ebitda":0, "dscr":0, "sector":"", "riskFlag":"Amber", "riskReason": str(e)}

    return state
