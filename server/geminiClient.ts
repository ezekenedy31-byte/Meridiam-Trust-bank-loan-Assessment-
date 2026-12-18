import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-helium';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Check the Settings > Secrets panel.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateExecutiveInsights(contextJson: string): Promise<string> {
  const ai = getClient();
  const systemInstruction = `You are a senior Nigerian commercial banking Chief Risk Advisor briefing the Managing Director, CFO, and Chief Risk Officer of Meridian Trust Bank PLC (reporting period: September 2026).

Strict rules:
- Use ONLY the exact Nigerian Naira (₦) figures, percentages, state names, employment categories, loan products, and model metrics provided in the JSON context. Never invent or hallucinate statistics.
- Format all currency in Nigerian Naira (₦) with thousands separators. Never mention USD, NTD, or foreign currencies.
- Distinguish correlation/predictive association from causation — do not claim macroeconomic inflation directly caused individual defaults.
- Clearly note these figures come from synthetic practice data for decision-support review, not automated lending decisions or regulatory filings.
- Keep your briefing crisp, executive, and structured under 4 short headings:
  1. Portfolio Concentration & Highest-Risk States
  2. Employment & Loan Product Vulnerability
  3. Repayment Behaviour & Model Diagnostics
  4. Recommended Management Considerations`;

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    input: `Analyze this live portfolio snapshot and model output for Meridian Trust Bank PLC:\n\n${contextJson}`,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  return interaction.output_text ?? 'Unable to generate executive insights from the current snapshot.';
}

export async function askBankingAssistant(
  question: string,
  contextJson: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>
): Promise<string> {
  const ai = getClient();
  const systemInstruction = `You are the Meridian Trust Bank PLC Credit Risk Intelligence Assistant supporting Nigerian banking executives, credit analysts, and risk managers (reporting period: September 2026).

Strict rules:
- Ground every numeric claim strictly in the live portfolio JSON snapshot, trained ML evaluation metrics, ECL calculations, and active stress test results provided below. Do not invent numbers.
- If a user asks a what-if question not already computed (e.g., "what if household expenses increase by 15%?"), reference the closest stress scenario numbers in the context and explain clearly which lever to adjust in the Credit Risk Decision Simulator for an exact re-run through the ML model.
- Use Nigerian Naira (₦) exclusively with commas as thousands separators.
- Distinguish predictive relationships from causal claims.
- Keep responses concise, structured, practical, and directly actionable (3–5 short paragraphs or bullet points max).`;

  const trimmedHistory = history.slice(-6).map((h) => `${h.role === 'user' ? 'Analyst' : 'Assistant'}: ${h.text}`).join('\n');
  const prompt = `Live Portfolio & ML Context (source of truth):\n${contextJson}\n\n${trimmedHistory ? `Recent conversation:\n${trimmedHistory}\n\n` : ''}Current Question from Meridian Trust Bank Analyst:\n${question}`;

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  return interaction.output_text ?? 'No response was returned. Please try rephrasing your question.';
}
