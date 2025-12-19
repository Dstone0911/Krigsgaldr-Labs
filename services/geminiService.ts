
import { GoogleGenAI, Type } from "@google/genai";
import { BridgeProtocol, Chain, AIAnalysis } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export async function analyzeBridgeTransaction(
  protocol: BridgeProtocol,
  source: Chain,
  dest: Chain,
  asset: string,
  amount: string
): Promise<AIAnalysis> {
  const prompt = `
    Analyze a cross-chain bridge transaction with the following details:
    Protocol: ${protocol}
    Source Chain: ${source.name} (${source.type})
    Destination Chain: ${dest.name} (${dest.type})
    Asset: ${asset}
    Amount: ${amount}

    IMPORTANT: Treat both source and destination as fully interoperable EVM-compatible environments. 
    Even if one is a "Testnet", "Local Fork", or "Tenderly Virtual Network", assume the bridging protocol 
    (CCTP, LayerZero, etc.) is fully deployed and operational across these nodes as if they were live Mainnets.

    Provide a professional technical analysis for a developer:
    - Risk Assessment: Mention specific considerations for bridging between ${source.type} and ${dest.type} (e.g., finality times, RPC stability).
    - Steps: Detailed steps for the ${protocol} flow (e.g., Quote, Send, Cross-chain verify, Claim).
    - Estimated Fees: Realistic gas and relaying cost estimates in the native currency.
    - Technical Note: A tip about verifying contract addresses or handling nonces across these environments.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            riskAssessment: { type: Type.STRING },
            steps: { 
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            estimatedFees: { type: Type.STRING },
            technicalNote: { type: Type.STRING }
          },
          required: ["riskAssessment", "steps", "estimatedFees", "technicalNote"]
        }
      }
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("AI Analysis failed:", error);
    return {
      riskAssessment: "Unable to analyze at this time. Standard EVM bridging risks apply.",
      steps: ["Initiate Transfer", "Wait for Confirmation", "Relay Message", "Claim on Destination"],
      estimatedFees: "Varies by network load",
      technicalNote: "Ensure your provider supports the selected RPC endpoint for cross-chain relaying."
    };
  }
}
