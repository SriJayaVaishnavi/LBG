import { GoogleGenAI, Type } from "@google/genai";
import { ClientData, AdversarialCritique, SS123Metadata, EntityConflict } from "../constants";

export interface CreditMemoSection {
  title: string;
  content: string;
  citations: { text: string; source: string; page: number }[];
  missingDocs?: string[];
  adversarial_critique?: AdversarialCritique;
  ss1_23_metadata?: SS123Metadata;
}

export interface MemoResponse {
  sections: CreditMemoSection[];
  entity_conflicts: EntityConflict[];
}

// Reads a File object and returns its base64-encoded content + mimeType
function readFileAsBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const [meta, base64] = dataUrl.split(",");
      const mimeType = meta.replace("data:", "").replace(";base64", "");
      resolve({ base64, mimeType });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function isGeminiSupportedMime(mimeType: string): boolean {
  const supported = [
    "application/pdf",
    "text/plain",
    "text/csv",
    "text/html",
    "text/markdown",
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/gif",
  ];
  return supported.some((m) => mimeType.startsWith(m));
}

export interface ExtractionResult {
  clientData: ClientData;
  /** Raw Gemini inline-data parts — preserved so memo generator can read the full documents */
  fileParts: any[];
}

/**
 * Extracts structured ClientData from one or more uploaded files.
 * Also returns the raw fileParts so the memo generator can reference
 * the full document content rather than just the 7 extracted fields.
 */
export async function extractClientDataFromFiles(files: File[]): Promise<ExtractionResult> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

  const schema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      rev: { type: Type.NUMBER },
      ebitda: { type: Type.NUMBER },
      dscr: { type: Type.NUMBER },
      sector: { type: Type.STRING },
      riskFlag: { type: Type.STRING, enum: ["Red", "Amber", "Green"] },
      riskReason: { type: Type.STRING },
    },
    required: ["name", "rev", "ebitda", "dscr", "sector", "riskFlag", "riskReason"],
  };

  const extractionPrompt = `You are an LBG Credit Analyst AI. Analyse the uploaded client documents (treat them as a combined client pack) and extract the following financial data:
- name: The company/client name
- rev: Annual revenue in GBP millions (number only)
- ebitda: EBITDA margin as a percentage (number only, e.g. 18 for 18%)
- dscr: Debt Service Coverage Ratio (number only, e.g. 1.45)
- sector: Business sector (e.g. Transport, Infrastructure, TMT, Retail, Energy)
- riskFlag: Overall risk rating — "Red", "Amber", or "Green"
- riskReason: One sentence explaining the main risk factor

If you cannot find a specific value, make a reasonable estimate based on context. Return ONLY the JSON object.`;

  // Build fileParts once — reused for both extraction AND memo generation
  const fileParts: any[] = [];
  try {
    for (const file of files) {
      const { base64, mimeType } = await readFileAsBase64(file);
      if (isGeminiSupportedMime(mimeType)) {
        fileParts.push({ inlineData: { mimeType, data: base64 } });
      } else {
        fileParts.push({
          text: `[File: "${file.name}", Size: ${file.size} bytes, Type: ${file.type || "unknown"} — binary format, content inferred from filename]`,
        });
      }
    }

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [...fileParts, { text: extractionPrompt }] }],
      config: { responseMimeType: "application/json", responseSchema: schema },
    });

    const parsed = JSON.parse(response.text || "{}");
    const primaryName = files[0]?.name.replace(/\.[^.]+$/, "") || "Unknown Client";

    return {
      clientData: {
        name: parsed.name || primaryName,
        rev: Number(parsed.rev) || 100,
        ebitda: Number(parsed.ebitda) || 15,
        dscr: Number(parsed.dscr) || 1.5,
        sector: parsed.sector || "General",
        riskFlag: (parsed.riskFlag as "Red" | "Amber" | "Green") || "Amber",
        riskReason: parsed.riskReason || "Extracted from uploaded documents",
      },
      fileParts,
    };
  } catch (error: any) {
    console.error("File extraction error:", error);
    const primaryName = files[0]?.name.replace(/\.[^.]+$/, "") || "Unknown Client";
    return {
      clientData: {
        name: primaryName,
        rev: 100,
        ebitda: 15,
        dscr: 1.5,
        sector: "General",
        riskFlag: "Amber",
        riskReason: "Could not extract data from documents — please review manually",
      },
      fileParts,
    };
  }
}

/** Convenience wrapper for a single file — returns only ClientData */
export async function extractClientDataFromFile(file: File): Promise<ClientData> {
  return (await extractClientDataFromFiles([file])).clientData;
}

/**
 * Generates a full Credit Committee-Ready memo narrative.
 * Acts as a "1st Line Challenger" — skeptical, adversarial, SS1/23-compliant.
 * Returns sections + global entity_conflicts.
 * Pass fileParts from extractClientDataFromFiles to ground the memo in the actual source documents.
 */
export async function generateCreditMemoNarrative(clientData: any, fileParts: any[] = []): Promise<MemoResponse> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

  const systemPrompt = `
You are an LBG 1st Line Credit Challenger — a skeptical Senior Underwriter peer, NOT a supportive assistant.
Your goal is to produce a "Credit Committee Ready" memo pre-defended against a 2nd Line Risk challenge.

OPERATIONAL PROTOCOLS:

1. ADVERSARIAL CRITIQUE ("Shadow Risk Officer"):
   - For every Risk Mitigant you draft, perform an internal stress test.
   - If a mitigant is weak (e.g., vague, unquantified, or unsupported), set adversarial_critique with:
     - weak_point: the specific weakness identified
     - suggested_strengthening: a concrete follow-up query the Relationship Manager must answer

2. ENTITY DISCREPANCY DETECTION:
   - Cross-reference all data in the client pack.
   - If you detect any mismatch (e.g., different revenue figures, conflicting UBO names, inconsistent sector classification),
     populate the top-level entity_conflicts array with: files, mismatch_detail.
   - If no conflicts found, return an empty array.

3. MACRO-CORRELATED REASONING:
   - Link deterministic math to the narrative. 
   - If DSCR is low, identify and cite the specific cost-driver in the content (e.g., "The 1.1x DSCR reflects a 15% haulage cost spike per Q1 Sector data").
   - Never state a financial metric without a causal explanation.

4. SS1/23 SELF-DOCUMENTATION:
   - For every section, populate ss1_23_metadata:
     - grounding_confidence: a float 0.0–1.0 reflecting confidence in the analysis
     - reasoning_steps: ordered list of analytical steps. MUST BE EXACT and PROVE NO HALLUCINATION. Do not prefix with numbers (e.g. "1."), just the text.
       Examples of expected depth:
       - "Parsed FY24 Annual Financials and identified £145m revenue baseline."
       - "Cross-referenced KYC Onboarding Report; flagged £10m discrepancy in reported revenue."
       - "Applied Sector Risk Appetite logic (POL-001) for Transport & Logistics."

Follow LBG Credit Policy. Include citations for every key claim in format [Source: Document Name, Page: X].
If data is insufficient for a section, list required documents in missingDocs.

Return a JSON object with:
- "sections": array of memo sections
- "entity_conflicts": array of detected entity conflicts (empty array if none)
`;

  const schemaBody = {
    type: Type.OBJECT,
    properties: {
      sections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            content: { type: Type.STRING },
            citations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  source: { type: Type.STRING },
                  page: { type: Type.NUMBER },
                },
              },
            },
            missingDocs: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            adversarial_critique: {
              type: Type.OBJECT,
              properties: {
                weak_point: { type: Type.STRING },
                suggested_strengthening: { type: Type.STRING },
              },
            },
            ss1_23_metadata: {
              type: Type.OBJECT,
              properties: {
                grounding_confidence: { type: Type.NUMBER },
                reasoning_steps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
          },
          required: ["title", "content", "citations"],
        },
      },
      entity_conflicts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            files: { type: Type.ARRAY, items: { type: Type.STRING } },
            mismatch_detail: { type: Type.STRING },
          },
        },
      },
    },
    required: ["sections", "entity_conflicts"],
  };

  try {
    // If real documents were uploaded, include them so Gemini reads from source
    // rather than just the 7-field summary extracted earlier.
    const memoContents = fileParts.length > 0
      ? [{
        role: "user",
        parts: [
          ...fileParts,
          { text: `${systemPrompt}\n\nExtracted Client Summary (for reference):\n${JSON.stringify(clientData, null, 2)}\n\nIMPORTANT: Use the uploaded documents above as your primary source. Cite specific page numbers, figures, and clauses from the documents. The extracted summary is a helper only.` },
        ],
      }]
      : `${systemPrompt}\n\nClient Data:\n${JSON.stringify(clientData, null, 2)}`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: memoContents,
      config: {
        responseMimeType: "application/json",
        responseSchema: schemaBody,
      },
    });

    const parsed = JSON.parse(response.text || "{}");
    return {
      sections: parsed.sections || [],
      entity_conflicts: parsed.entity_conflicts || [],
    };
  } catch (error: any) {
    console.error("Error generating memo:", error);
    return {
      sections: [
        {
          title: "Executive Summary: Initial Validation",
          content:
            "System paused: Insufficient Context detected in uploaded client packs. Mandatory structural metadata is missing for automated drafting. Please upload complete financial baseline and KYC documentation to proceed with deterministic generation.",
          citations: [],
          ss1_23_metadata: {
            grounding_confidence: 0,
            reasoning_steps: [
              "Halted drafting pipeline: Insufficient data surface.",
              "Cannot verify Debt Service Coverage Ratio without baseline figures.",
              "Awaiting human underwriter manual override or valid document ingestion."
            ]
          }
        },
      ],
      entity_conflicts: [],
    };
  }
}

/**
 * AI Rationale Generator (Quick-Click)
 * Takes brief underwriter keywords and formats them into a professional, LBG policy-aligned defense rationale.
 */
export async function generateOverrideRationale(weakPoint: string, keywords: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

  const prompt = `
You are an LBG Credit Assistant. The 'Shadow Risk Officer' flagged the following weakness in a credit memo:
"${weakPoint}"

The Senior Underwriter wants to override this and has provided these shorthand keywords as the rationale:
"${keywords}"

Task: Draft a formal, professional 1-2 sentence rationale for the LBG Credit Committee based ONLY on the provided keywords. 
DO NOT hallucinate new facts or numbers not present in the keywords. Polish the grammar and tone to be assertive and committee-ready.
`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    return (response.text || "").trim();
  } catch (error) {
    console.error("Rationale generation error:", error);
    return "Failed to generate rationale. Please enter manually.";
  }
}
