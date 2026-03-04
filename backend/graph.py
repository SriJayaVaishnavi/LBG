"""
LangGraph StateGraph — wires all agent nodes and conditional edges.
"""
from langgraph.graph import StateGraph, END
from .state import GraphState
from .agents.ingestor import ingestor_node
from .agents.compliance import compliance_node, route_after_compliance
from .agents.drafter import drafter_node
from .agents.shadow_ro import shadow_ro_node, route_after_sro
from .agents.finalize import finalize_node


def build_graph() -> StateGraph:
    """Build and compile the LangGraph StateGraph."""
    graph = StateGraph(GraphState)

    # ── Register Nodes ──────────────────────────────────────
    graph.add_node("ingestor",    ingestor_node)
    graph.add_node("compliance",  compliance_node)
    graph.add_node("drafter",     drafter_node)
    graph.add_node("shadow_ro",   shadow_ro_node)
    graph.add_node("finalize",    finalize_node)

    # ── Entry Point ─────────────────────────────────────────
    graph.set_entry_point("ingestor")

    # ── Linear Edges ────────────────────────────────────────
    graph.add_edge("ingestor", "compliance")

    # ── Conditional Edge: Compliance → Drafter or Halt ─────
    graph.add_conditional_edges(
        "compliance",
        route_after_compliance,
        {
            "conflict_halt": END,   # Paused — FastAPI handles resumption via /api/resolve-conflict
            "drafter": "drafter",
        }
    )

    # ── Linear Edge: Drafter → Shadow RO ────────────────────
    graph.add_edge("drafter", "shadow_ro")

    # ── Conditional Edge: SRO → Loop or Finalise ────────────
    graph.add_conditional_edges(
        "shadow_ro",
        route_after_sro,
        {
            "drafter": "drafter",    # Loop back for rewrite
            "finalize": "finalize",  # Accept and assemble output
        }
    )

    # ── Final Edge ───────────────────────────────────────────
    graph.add_edge("finalize", END)

    return graph.compile()
