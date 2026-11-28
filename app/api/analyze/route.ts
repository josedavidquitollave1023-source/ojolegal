
import { GoogleGenAI, Type } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

const esquemaRespuesta = {
  type: Type.OBJECT,
  properties: {
    nivel_riesgo: {
      type: Type.STRING,
      enum: ["ALTO", "MEDIO", "BAJO"],
    },
    titulo_alerta: {
      type: Type.STRING,
    },
    respuesta_voz: {
      type: Type.STRING,
    },
    trampas_detectadas: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    consejo_practico: {
      type: Type.STRING,
    },
  },
  required: [
    "nivel_riesgo",
    "titulo_alerta",
    "respuesta_voz",
    "trampas_detectadas",
    "consejo_practico",
  ],
};

function limitarPalabras(texto: string, maximo: number): string {
  return texto.trim().split(/\s+/).slice(0, maximo).join(" ");
}

export async function POST(request: Request) {
  try {
    if (!ai) {
      return Response.json(
        { error: "La API Key de Gemini no está configurada." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { image, question } = body;

    if (typeof image !== "string" || typeof question !== "string") {
      return Response.json(
        { error: "Falta la imagen o la pregunta." },
        { status: 400 }
      );
    }

    if (question.trim().length === 0 || question.length > 1000) {
      return Response.json(
        { error: "La pregunta debe tener entre 1 y 1000 caracteres." },
        { status: 400 }
      );
    }

    const coincidencia = image.match(
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/
    );

    if (!coincidencia) {
      return Response.json(
        { error: "La imagen no tiene un formato válido." },
        { status: 400 }
      );
    }

    const mimeType = coincidencia[1];
    const imageData = coincidencia[2].replace(/\s/g, "");

    const tamanoEstimado = Math.floor((imageData.length * 3) / 4);

    if (tamanoEstimado > 8 * 1024 * 1024) {
      return Response.json(
        { error: "La imagen supera el límite de 8 MB." },
        { status: 413 }
      );
    }

    const instrucciones = `
Eres OjoLegal, un asistente de inteligencia artificial
que ayuda a las personas a identificar riesgos en contratos,
recibos y documentos comerciales.

Analiza cuidadosamente la fotografía proporcionada.

Debes identificar:
- Cláusulas abusivas o potencialmente perjudiciales.
- Multas y penalizaciones excesivas.
- Cobros ocultos o adicionales.
- Condiciones desfavorables para el usuario.
- Montos, porcentajes y fechas relevantes.

REGLAS:
1. No inventes información que no aparezca en el documento.
2. Si una parte no es legible, indícalo.
3. Clasifica el riesgo como ALTO, MEDIO o BAJO.
4. El título debe tener máximo 6 palabras.
5. La respuesta de voz debe tener máximo 35 palabras.
6. El consejo debe ser concreto y práctico.
7. Si no encuentras problemas, no inventes trampas.
8. No afirmes que algo es ilegal sin suficiente fundamento.
9. Si no puedes determinar el riesgo por falta de información,
   explica esa limitación y evita presentar conclusiones como hechos.

La pregunta del usuario es:
${question}

IMPORTANTE:
Proporciona orientación preventiva. No sustituyas
el asesoramiento de un profesional del derecho.
`;

    const resultado = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageData,
              },
            },
            {
              text: instrucciones,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: esquemaRespuesta,
        maxOutputTokens: 1500,
      },
    });

    if (!resultado.text) {
      throw new Error("Gemini no devolvió resultados.");
    }

    const analisis = JSON.parse(resultado.text);

    const valido =
      ["ALTO", "MEDIO", "BAJO"].includes(analisis.nivel_riesgo) &&
      typeof analisis.titulo_alerta === "string" &&
      analisis.titulo_alerta.trim().length > 0 &&
      typeof analisis.respuesta_voz === "string" &&
      analisis.respuesta_voz.trim().length > 0 &&
      Array.isArray(analisis.trampas_detectadas) &&
      analisis.trampas_detectadas.every(
        (item: unknown) => typeof item === "string"
      ) &&
      typeof analisis.consejo_practico === "string" &&
      analisis.consejo_practico.trim().length > 0;

    if (!valido) {
      throw new Error("La respuesta recibida no es válida.");
    }

    return Response.json({
      nivel_riesgo: analisis.nivel_riesgo,
      titulo_alerta: limitarPalabras(analisis.titulo_alerta, 6),
      respuesta_voz: limitarPalabras(analisis.respuesta_voz, 35),
      trampas_detectadas: analisis.trampas_detectadas,
      consejo_practico: analisis.consejo_practico,
    });

  } catch (error) {
    console.error("Error en el análisis de OjoLegal:", error);

    return Response.json(
      {
        error: "No se pudo analizar el documento. Inténtalo nuevamente.",
      },
      { status: 500 }
    );
  }
}
