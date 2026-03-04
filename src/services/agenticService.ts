/**
 * agenticService.ts
 * 
 * Thin SSE adapter that calls the FastAPI LangGraph backend (port 8000).
 * Exposes the same callback interface shape that App.tsx already uses.
 * 
 * Falls back to the original geminiService.ts if the backend is unreachable,
 * so all existing functionality is fully preserved.
 */

import type { MemoResponse } from './geminiService';
import { generateCreditMemoNarrative, extractClientDataFromFiles } from './geminiService';
import type { ClientData, EntityConflict } from '../constants';

const BACKEND_URL = 'http://localhost:8000';

export type AgentStatus = {
    node: string;
    message: string;
    agent_statuses?: string[];
};

export type MemoCallbacks = {
    onStatusUpdate: (status: AgentStatus) => void;
    onConflictDetected: (sessionId: string, conflicts: EntityConflict[], extractedClient?: Partial<ClientData>) => void;
    onComplete: (memo: MemoResponse, extractedClient?: Partial<ClientData>) => void;
    onError: (msg: string) => void;
};

/** Check if the Python backend is running */
export async function isBackendAvailable(): Promise<boolean> {
    try {
        const res = await fetch(`${BACKEND_URL}/api/health`, { signal: AbortSignal.timeout(2000) });
        return res.ok;
    } catch {
        return false;
    }
}

/**
 * Main entry point — calls the FastAPI backend, parses SSE stream.
 * Falls back to browser-side geminiService if the backend is down.
 */
export async function generateMemoAgentic(
    files: File[],
    callbacks: MemoCallbacks
): Promise<void> {
    // 1. Check if backend is available
    const backendUp = await isBackendAvailable();

    if (!backendUp) {
        console.warn('[agenticService] Backend not reachable — falling back to browser-side geminiService.');
        callbacks.onStatusUpdate({ node: 'fallback', message: '⚠️ Agentic backend offline — using direct AI mode.' });
        try {
            // Re-use the static import of extractClientDataFromFiles for the fallback
            const { clientData, fileParts } = await extractClientDataFromFiles(files);
            const memo = await generateCreditMemoNarrative(clientData, fileParts);
            callbacks.onComplete(memo, clientData);
        } catch (err: any) {
            callbacks.onError(err?.message || 'Fallback generation failed.');
        }
        return;
    }

    // 2. Build multipart form data
    const formData = new FormData();
    files.forEach(f => formData.append('files', f));

    callbacks.onStatusUpdate({ node: 'orchestrator', message: '🚀 Connecting to LangGraph agent swarm...' });

    try {
        const response = await fetch(`${BACKEND_URL}/api/generate-memo`, {
            method: 'POST',
            body: formData,
        });

        if (!response.ok || !response.body) {
            throw new Error(`Backend returned ${response.status}`);
        }

        // 3. Parse SSE stream
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            let currentEvent = '';
            for (const line of lines) {
                if (line.startsWith('event: ')) {
                    currentEvent = line.slice(7).trim();
                } else if (line.startsWith('data: ') && currentEvent) {
                    try {
                        const payload = JSON.parse(line.slice(6).trim());

                        switch (currentEvent) {
                            case 'agent_update':
                                callbacks.onStatusUpdate({
                                    node: payload.node || '',
                                    message: payload.message || '',
                                    agent_statuses: payload.agent_statuses,
                                });
                                break;

                            case 'conflict_detected':
                                callbacks.onConflictDetected(
                                    payload.session_id,
                                    payload.conflicts || [],
                                    payload.extracted_client
                                );
                                break;

                            case 'memo_complete':
                                callbacks.onComplete(
                                    {
                                        sections: payload.sections || [],
                                        entity_conflicts: payload.entity_conflicts || [],
                                    },
                                    payload.extracted_client
                                );
                                break;

                            case 'error':
                                callbacks.onError(payload.message || 'Unknown error from backend.');
                                break;
                        }
                    } catch {
                        // Ignore malformed SSE lines
                    }
                    currentEvent = '';
                }
            }
        }
    } catch (err: any) {
        callbacks.onError(err?.message || 'Failed to connect to agentic backend.');
    }
}

/**
 * Resume a paused graph after the underwriter resolves entity conflicts.
 */
export async function resolveConflictAndResume(
    sessionId: string,
    resolvedConflicts: EntityConflict[],
    callbacks: MemoCallbacks
): Promise<void> {
    callbacks.onStatusUpdate({ node: 'orchestrator', message: '✅ Conflict resolved. Resuming agent swarm...' });

    try {
        const response = await fetch(`${BACKEND_URL}/api/resolve-conflict`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: sessionId, resolved_conflicts: resolvedConflicts }),
        });

        if (!response.ok || !response.body) {
            throw new Error(`Resolve endpoint returned ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            let currentEvent = '';
            for (const line of lines) {
                if (line.startsWith('event: ')) {
                    currentEvent = line.slice(7).trim();
                } else if (line.startsWith('data: ') && currentEvent) {
                    try {
                        const payload = JSON.parse(line.slice(6).trim());
                        switch (currentEvent) {
                            case 'agent_update':
                                callbacks.onStatusUpdate({ node: payload.node || '', message: payload.message || '' });
                                break;
                            case 'memo_complete':
                                callbacks.onComplete(
                                    { sections: payload.sections || [], entity_conflicts: payload.entity_conflicts || [] },
                                    payload.extracted_client
                                );
                                break;
                            case 'error':
                                callbacks.onError(payload.message || 'Resume error.');
                                break;
                        }
                    } catch { /* ignore */ }
                    currentEvent = '';
                }
            }
        }
    } catch (err: any) {
        callbacks.onError(err?.message || 'Failed to resume graph.');
    }
}
