"""
Finalize Node
Assembles the final memo output in the exact JSON schema the React frontend expects.
Also writes the PRA SS1/23 audit log to a local JSON file.
"""
import json
import os
from datetime import datetime
from ..state import GraphState


def finalize_node(state: GraphState) -> GraphState:
    """Assemble final output and persist audit trail."""
    # The final_sections are already in the shape the React app expects.
    # Just ensure entity_conflicts are sanitised for JSON serialisation.

    state["status_message"] = "✅ Orchestration complete. Memo ready for review."
    state["agent_statuses"] = state.get("agent_statuses", []) + [state["status_message"]]
    state["audit_log"] = state.get("audit_log", []) + [{
        "agent": "FINALIZER",
        "timestamp": datetime.utcnow().isoformat(),
        "action": "FINALIZE_COMPLETE",
        "sections_count": len(state.get("final_sections", [])),
        "conflicts_count": len(state.get("entity_conflicts", []))
    }]

    # Persist audit log to local JSON file (no PostgreSQL required for this version)
    try:
        audit_dir = os.path.join(os.path.dirname(__file__), "..", "audit_logs")
        os.makedirs(audit_dir, exist_ok=True)
        audit_file = os.path.join(audit_dir, f"{state['client_id']}_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}.json")
        with open(audit_file, "w") as f:
            json.dump({
                "client_id": state["client_id"],
                "session_timestamp": datetime.utcnow().isoformat(),
                "ss1_23_ref": "PRA SS1/23 §4.2 – Model Risk Management",
                "audit_log": state["audit_log"],
                "entity_conflicts": state.get("entity_conflicts", []),
                "section_count": len(state.get("final_sections", []))
            }, f, indent=2)
    except Exception as e:
        # Non-fatal — don't break the flow if audit file write fails
        print(f"[AUDIT] Failed to write audit log: {e}")

    return state
