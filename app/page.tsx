
'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Zap,
} from 'lucide-react';

type NivelRiesgo = 'ALTO' | 'MEDIO' | 'BAJO';

type TipoConsulta =
  | 'RESUMEN'
  | 'RIESGOS'
  | 'PAGOS'
  | 'INCUMPLIMIENTO'
  | 'CANCELACION'
  | 'REVISION'
  | 'CONSULTA_ESPECIFICA';

interface AnalisisContrato {
  tipo_consulta: TipoConsulta;
  nivel_riesgo: NivelRiesgo;
  titulo_alerta: string;
  fragmento_documento: string;
  explicacion_riesgo: string;
  respuesta_voz: string;
  trampas_detectadas: string[];
  consejo_practico: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionConstructorLike {
  new(): SpeechRecognitionInstanceLike;
}

// Encabezados adaptados a la intención de la consulta.
const ENCABEZADOS_CONSULTA: Record<TipoConsulta, string> = {
  RESUMEN: 'Resumen del documento',
  RIESGOS: 'Posibles riesgos identificados',
  PAGOS: 'Detalle de pagos y cobros',
  INCUMPLIMIENTO: 'Consecuencias del incumplimiento',
  CANCELACION: 'Condiciones de cancelación',
  REVISION: 'Aspectos que debes revisar',
  CONSULTA_ESPECIFICA: 'Información solicitada',
};

// Datos de ejemplo para Demo Rápida.
const DEMO_RAPIDA_DATA: AnalisisContrato = {
  tipo_consulta: 'RIESGOS',
  nivel_riesgo: 'ALTO',

  titulo_alerta: 'Renovación automática y penalidad alta',

  fragmento_documento:
    'El contrato se renovará automáticamente por un periodo adicional de doce meses, salvo aviso escrito con sesenta días de anticipación.',

  explicacion_riesgo:
    'La renovación automática puede obligar al inquilino a continuar con el contrato durante otro año si no comunica su decisión dentro del plazo establecido.',

  respuesta_voz:
    'Atención: el contrato se renueva automáticamente por doce meses y establece una multa del treinta por ciento si terminas antes.',

  trampas_detectadas: [
    'Renovación automática por 1 año si no avisas 60 días antes.',
    'Comisión por mantenimiento mensual no detallada.',
    'Penalidad del 30% sobre el saldo restante por terminación anticipada.',
  ],

  consejo_practico:
    'Solicita eliminar la renovación automática y exige el desglose de todos los cargos antes de firmar.',
};

const TAMANO_MAXIMO_IMAGEN = 5 * 1024 * 1024;

const FORMATOS_PERMITIDOS = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

export default function HomePage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cameraStreamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const questionRef = useRef<string>('');

  const [camaraLista, setCamaraLista] = useState<boolean>(false);
  const [errorCamara, setErrorCamara] = useState<string>('');
  const [fotoBase64, setFotoBase64] = useState<string | null>(null);

  const [pregunta, setPregunta] = useState<string>('');
  const [grabando, setGrabando] = useState<boolean>(false);
  const [errorVoz, setErrorVoz] = useState<string>('');

  const [cargando, setCargando] = useState<boolean>(false);
  const [errorApi, setErrorApi] = useState<string>('');
  const [resultado, setResultado] = useState<AnalisisContrato | null>(null);
  const [hablando, setHablando] = useState<boolean>(false);

  useEffect(() => {
    questionRef.current = pregunta;
  }, [pregunta]);

  // Detener la reproducción de voz.
  const detenerVoz = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    setHablando(false);
  };

  // Leer la respuesta del análisis en voz alta.
  const leerEnVozAlta = (texto: string) => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }

    const limpio = texto.trim();

    if (!limpio) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(limpio);

    utterance.lang = 'es-BO';
    utterance.rate = 1.02;

    utterance.onstart = () => setHablando(true);
    utterance.onend = () => setHablando(false);
    utterance.onerror = () => setHablando(false);

    window.speechSynthesis.speak(utterance);
  };

  // Detener correctamente todas las pistas de la cámara.
  const detenerCamara = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });

      cameraStreamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCamaraLista(false);
  };

  // Iniciar la cámara trasera.
  const iniciarCamara = async () => {
    setErrorCamara('');
    setErrorApi('');
    setFotoBase64(null);
    setResultado(null);

    detenerVoz();
    detenerCamara();

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('La cámara no está disponible.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      cameraStreamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;

        await videoRef.current.play();

        setCamaraLista(true);
      } else {
        detenerCamara();

        throw new Error('No se pudo iniciar la cámara.');
      }
    } catch {
      detenerCamara();

      setErrorCamara(
        'Activa los permisos de cámara o utiliza HTTPS en el celular. También puedes subir una imagen desde la galería o utilizar Demo Rápida.'
      );

      setCamaraLista(false);
    }
  };

  // Seleccionar una imagen existente desde el dispositivo.
  const seleccionarImagen = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const archivo = event.target.files?.[0];

    if (!archivo) return;

    setErrorApi('');

    if (!FORMATOS_PERMITIDOS.includes(archivo.type)) {
      setErrorApi('Selecciona una imagen JPG, PNG o WEBP.');
      event.target.value = '';
      return;
    }

    if (archivo.size > TAMANO_MAXIMO_IMAGEN) {
      setErrorApi('La imagen no debe superar los 5 MB.');
      event.target.value = '';
      return;
    }

    const lector = new FileReader();

    lector.onload = () => {
      if (typeof lector.result !== 'string') {
        setErrorApi('No se pudo cargar la imagen.');
        return;
      }

      detenerCamara();
      detenerVoz();

      setFotoBase64(lector.result);
      setResultado(null);
      setErrorApi('');
      setErrorCamara('');
    };

    lector.onerror = () => {
      setErrorApi('Ocurrió un error al leer la imagen.');
    };

    lector.readAsDataURL(archivo);

    // Permite volver a seleccionar el mismo archivo.
    event.target.value = '';
  };

  // Capturar una fotografía desde la cámara.
  const capturarFotograma800 = (): string | null => {
    if (fotoBase64) return fotoBase64;

    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas) return null;

    if (
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      !video.videoWidth ||
      !video.videoHeight
    ) {
      return null;
    }

    const anchoOrig = video.videoWidth;
    const altoOrig = video.videoHeight;

    const maxAncho = Math.min(800, anchoOrig);

    const altoCalculado = Math.round(
      (altoOrig / anchoOrig) * maxAncho
    );

    canvas.width = maxAncho;
    canvas.height = altoCalculado;

    const ctx = canvas.getContext('2d');

    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.75);

    setFotoBase64(dataUrl);

    // La fotografía ya fue capturada, por lo que podemos detener la cámara.
    detenerCamara();

    return dataUrl;
  };

  // Enviar la fotografía y la pregunta al backend.
  const analizarContrato = async (preguntaOverride?: string) => {
    const imagenParaEnviar = capturarFotograma800();

    if (!imagenParaEnviar) {
      setErrorApi(
        'No hay una imagen disponible. Permite la cámara, espera a que se active o selecciona una fotografía de la galería.'
      );

      return;
    }

    const textoPregunta =
      (preguntaOverride ?? questionRef.current).trim() ||
      'Revisa este contrato o recibo y avísame sobre cláusulas abusivas o cobros ocultos.';

    setCargando(true);
    setErrorApi('');

    detenerVoz();

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image: imagenParaEnviar,
          question: textoPregunta,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || 'Error al analizar el documento.'
        );
      }

      // Normalizar el nivel de riesgo.
      const riesgoRaw = String(
        data?.nivel_riesgo || 'MEDIO'
      ).toUpperCase();

      const nivelNormalizado: NivelRiesgo =
        riesgoRaw === 'ALTO' || riesgoRaw === 'BAJO'
          ? riesgoRaw
          : 'MEDIO';

      // Comprobar y normalizar el tipo de consulta.
      const tipoRaw = String(
        data?.tipo_consulta || 'CONSULTA_ESPECIFICA'
      ).toUpperCase();

      const tiposPermitidos: TipoConsulta[] = [
        'RESUMEN',
        'RIESGOS',
        'PAGOS',
        'INCUMPLIMIENTO',
        'CANCELACION',
        'REVISION',
        'CONSULTA_ESPECIFICA',
      ];

      const tipoNormalizado: TipoConsulta =
        tiposPermitidos.includes(tipoRaw as TipoConsulta)
          ? (tipoRaw as TipoConsulta)
          : 'CONSULTA_ESPECIFICA';

      // Construir el resultado recibido del backend.
      const parsed: AnalisisContrato = {
        tipo_consulta: tipoNormalizado,

        nivel_riesgo: nivelNormalizado,

        titulo_alerta: String(
          data?.titulo_alerta || 'Revisión del documento'
        ),

        fragmento_documento: String(
          data?.fragmento_documento ||
          'No se identificó un fragmento textual específico.'
        ),

        explicacion_riesgo: String(
          data?.explicacion_riesgo ||
          'No se recibió una explicación específica del documento.'
        ),

        respuesta_voz: String(
          data?.respuesta_voz ||
          data?.titulo_alerta ||
          'Revisa los puntos detectados antes de firmar.'
        ),

        trampas_detectadas: Array.isArray(
          data?.trampas_detectadas
        )
          ? data.trampas_detectadas.map(String)
          : [],

        consejo_practico: String(
          data?.consejo_practico ||
          'Verifica cada monto y plazo por escrito.'
        ),
      };

      setResultado(parsed);

      leerEnVozAlta(parsed.respuesta_voz);
    } catch (err) {
      setErrorApi(
        err instanceof Error
          ? err.message
          : 'Falló la conexión con el servidor. Usa Demo Rápida si estás en vivo.'
      );
    } finally {
      setCargando(false);
    }
  };

  // Activar o detener el reconocimiento de voz.
  const alternarMicrofono = () => {
    setErrorVoz('');

    if (grabando && recognitionRef.current) {
      recognitionRef.current.stop();
      setGrabando(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructorLike;
      webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
    };

    const RecognitionCtor =
      win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      setErrorVoz(
        'Voz no disponible en este navegador. Escribe tu pregunta y pulsa Analizar ahora.'
      );

      return;
    }

    const recognition = new RecognitionCtor();

    recognition.lang = 'es-BO';
    recognition.continuous = false;
    recognition.interimResults = true;

    // Evita reutilizar una pregunta anterior si no se reconoce voz nueva.
    let ultimaTranscripcion = '';

    recognition.onresult = (
      event: SpeechRecognitionEventLike
    ) => {
      let texto = '';

      for (let i = 0; i < event.results.length; i++) {
        texto += event.results[i][0].transcript;
      }

      ultimaTranscripcion = texto;

      setPregunta(texto);
    };

    recognition.onerror = () => {
      setErrorVoz(
        'Error con el micrófono. Intenta de nuevo o escribe tu duda.'
      );

      setGrabando(false);
    };

    recognition.onend = () => {
      setGrabando(false);

      if (ultimaTranscripcion.trim()) {
        void analizarContrato(ultimaTranscripcion.trim());
      }
    };

    recognitionRef.current = recognition;

    setGrabando(true);

    try {
      recognition.start();
    } catch {
      setGrabando(false);

      setErrorVoz(
        'No se pudo activar el micrófono. Intenta nuevamente.'
      );
    }
  };

  // Mostrar una demostración con datos de ejemplo.
  const activarDemoRapida = () => {
    setErrorApi('');
    setErrorCamara('');

    setPregunta(
      '¿Tiene cobros ocultos o cláusulas abusivas?'
    );

    setResultado(DEMO_RAPIDA_DATA);

    leerEnVozAlta(DEMO_RAPIDA_DATA.respuesta_voz);
  };

  // Iniciar la cámara y liberar recursos al abandonar la página.
  useEffect(() => {
    void iniciarCamara();

    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => {
          track.stop();
        });

        cameraStreamRef.current = null;
      }

      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }

      if (
        typeof window !== 'undefined' &&
        'speechSynthesis' in window
      ) {
        window.speechSynthesis.cancel();
      }
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Configuración visual del semáforo.
  const semaforo =
    resultado?.nivel_riesgo === 'ALTO'
      ? {
          badge: 'bg-red-600 text-white',
          card: 'bg-red-950/70 border-red-500 text-red-100',
          label: 'SEMÁFORO ROJO · RIESGO ALTO',
          icon: (
            <AlertCircle className="w-6 h-6 text-red-400 shrink-0" />
          ),
        }
      : resultado?.nivel_riesgo === 'BAJO'
        ? {
            badge: 'bg-emerald-600 text-white',
            card: 'bg-emerald-950/70 border-emerald-500 text-emerald-100',
            label: 'SEMÁFORO VERDE · RIESGO BAJO',
            icon: (
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
            ),
          }
        : {
            badge: 'bg-amber-500 text-zinc-950',
            card: 'bg-amber-950/70 border-amber-400 text-amber-100',
            label: 'SEMÁFORO AMARILLO · RIESGO MEDIO',
            icon: (
              <AlertTriangle className="w-6 h-6 text-amber-300 shrink-0" />
            ),
          };

  return (
    <main className="min-h-screen bg-black text-white flex flex-col max-w-md mx-auto px-4 py-3 gap-4">

      {/* ENCABEZADO */}
      <header className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-400" />

          <h1 className="text-lg font-extrabold tracking-tight">
            OjoLegal
          </h1>
        </div>

        <button
          type="button"
          onClick={activarDemoRapida}
          className="flex items-center gap-1 text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-amber-300 px-2.5 py-1.5 rounded-lg transition cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5" />
          Demo Rápida
        </button>
      </header>

      {/* VISUALIZACIÓN DE CÁMARA O IMAGEN */}
      <section className="relative w-full aspect-[3/4] bg-zinc-950 rounded-2xl overflow-hidden border-2 border-zinc-800 flex items-center justify-center">

        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${
            camaraLista && !fotoBase64 ? 'block' : 'hidden'
          }`}
        />

        {fotoBase64 && (
          <img
            src={fotoBase64}
            alt="Documento seleccionado"
            className="w-full h-full object-contain bg-black"
          />
        )}

        <div className="pointer-events-none absolute inset-5 border-2 border-dashed border-amber-400/80 rounded-xl flex flex-col justify-between p-2">

          <span className="self-start bg-black/75 text-[11px] font-semibold text-amber-300 px-2 py-0.5 rounded">
            Encuadra el contrato o recibo
          </span>

          <span className="self-end bg-black/75 text-[11px] text-zinc-200 px-2 py-0.5 rounded">
            {fotoBase64 ? 'Documento seleccionado' : 'Cámara trasera'}
          </span>
        </div>

        {!camaraLista && !fotoBase64 && (
          <div className="px-4 text-center text-xs text-zinc-300 z-10">
            {errorCamara || 'Iniciando cámara trasera...'}
          </div>
        )}
      </section>

      <canvas ref={canvasRef} className="hidden" />

      {/* CONTROLES */}
      <section className="flex flex-col gap-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-3">

        {/* MICRÓFONO Y NUEVA FOTOGRAFÍA */}
        <div className="flex items-center justify-between gap-2">

          <button
            type="button"
            onClick={alternarMicrofono}
            className={`flex-1 flex items-center justify-center gap-2 font-bold py-3.5 px-4 rounded-xl text-sm transition cursor-pointer ${
              grabando
                ? 'bg-red-600 text-white animate-pulse'
                : 'bg-amber-400 hover:bg-amber-300 text-black'
            }`}
          >
            {grabando ? (
              <>
                <MicOff className="w-5 h-5" />
                Detener y analizar
              </>
            ) : (
              <>
                <Mic className="w-5 h-5" />
                Hablar pregunta
              </>
            )}
          </button>

          {fotoBase64 && (
            <button
              type="button"
              onClick={() => void iniciarCamara()}
              className="flex items-center justify-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold py-3.5 px-3 rounded-xl transition cursor-pointer"
              title="Tomar otra fotografía"
            >
              <RotateCcw className="w-4 h-4" />
              Foto
            </button>
          )}
        </div>

        {/* SELECCIONAR IMAGEN DE GALERÍA */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={seleccionarImagen}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white font-semibold py-3 rounded-xl text-sm transition cursor-pointer"
        >
          <ImagePlus className="w-4 h-4 text-amber-400" />
          Subir imagen desde galería
        </button>

        {/* PREGUNTA ESCRITA */}
        <input
          type="text"
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value)}
          placeholder="Pregunta en vivo o escribe aquí (ej. ¿hay cobros ocultos?)"
          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-amber-400"
        />

        {errorVoz && (
          <p className="text-xs text-amber-300">
            {errorVoz}
          </p>
        )}

        {/* ANALIZAR */}
        <button
          type="button"
          onClick={() => void analizarContrato()}
          disabled={cargando}
          className="w-full flex items-center justify-center gap-2 bg-white hover:bg-zinc-200 disabled:opacity-50 text-black font-extrabold py-3 rounded-xl text-sm transition cursor-pointer"
        >
          <Camera className="w-4 h-4" />

          {cargando
            ? 'Analizando con IA...'
            : 'Analizar ahora'}
        </button>

        {errorApi && (
          <p className="text-xs text-red-400 font-medium">
            {errorApi}
          </p>
        )}
      </section>

      {/* RESULTADO DEL ANÁLISIS */}
      {resultado && (
        <section
          className={`border-2 rounded-2xl p-4 flex flex-col gap-3 ${semaforo.card}`}
        >

          {/* SEMÁFORO Y CONTROLES DE VOZ */}
          <div className="flex items-center justify-between gap-2">

            <span
              className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${semaforo.badge}`}
            >
              {semaforo.label}
            </span>

            <div className="flex items-center gap-1.5">

              <button
                type="button"
                onClick={() =>
                  leerEnVozAlta(resultado.respuesta_voz)
                }
                className="flex items-center gap-1 text-xs font-semibold bg-black/40 hover:bg-black/60 text-white px-2.5 py-1.5 rounded-lg transition cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Repetir
              </button>

              <button
                type="button"
                onClick={detenerVoz}
                disabled={!hablando}
                className="flex items-center gap-1 text-xs font-semibold bg-black/40 hover:bg-black/60 disabled:opacity-40 text-white px-2.5 py-1.5 rounded-lg transition cursor-pointer"
              >
                <VolumeX className="w-3.5 h-3.5" />
                Silenciar
              </button>
            </div>
          </div>

          {/* TÍTULO DE ALERTA */}
          <div className="flex items-start gap-2">
            {semaforo.icon}

            <h2 className="text-base font-bold leading-snug">
              {resultado.titulo_alerta}
            </h2>
          </div>

          {/* EVIDENCIA Y EXPLICACIÓN ADAPTADA */}
          <div className="bg-black/30 rounded-xl p-3">

            <p className="text-xs font-bold uppercase tracking-wide opacity-90 mb-2">
              Evidencia del documento
            </p>

            <div className="border-l-4 border-amber-400 pl-3 py-1">
              <p className="text-sm italic leading-relaxed">
                "{resultado.fragmento_documento}"
              </p>
            </div>

            <p className="text-xs font-bold uppercase tracking-wide opacity-90 mt-4 mb-1">
              {ENCABEZADOS_CONSULTA[resultado.tipo_consulta]}
            </p>

            <p className="text-sm leading-relaxed">
              {resultado.explicacion_riesgo}
            </p>

          </div>

          {/* CONDICIONES QUE MERECEN ATENCIÓN */}
          {resultado.trampas_detectadas.length > 0 && (
            <div className="bg-black/30 rounded-xl p-3">

              <p className="text-xs font-bold uppercase tracking-wide opacity-90 mb-1.5">
                Condiciones que merecen atención
              </p>

              <ul className="list-disc list-inside text-sm space-y-1">
                {resultado.trampas_detectadas.map(
                  (trampa, idx) => (
                    <li key={idx}>{trampa}</li>
                  )
                )}
              </ul>
            </div>
          )}

          {/* CONSEJO PRÁCTICO */}
          <div className="bg-black/30 rounded-xl p-3">

            <p className="text-xs font-bold uppercase tracking-wide opacity-90 mb-1">
              Consejo práctico
            </p>

            <p className="text-sm font-medium leading-relaxed">
              {resultado.consejo_practico}
            </p>
          </div>

        </section>
      )}
    </main>
  );
}
