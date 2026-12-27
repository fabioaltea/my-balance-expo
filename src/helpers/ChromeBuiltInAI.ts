type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LanguageModelSession {
  prompt(
    input: string,
    options: { responseConstraint: object; signal?: AbortSignal },
  ): Promise<string>;
  destroy(): void;
}

interface LanguageModelApi {
  availability(): Promise<Availability>;
  create(options?: {
    signal?: AbortSignal;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<LanguageModelSession>;
}

function getLanguageModel() {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { LanguageModel?: LanguageModelApi }).LanguageModel;
}

export async function getChromeAIAvailability(): Promise<Availability> {
  try {
    return (await getLanguageModel()?.availability()) ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}

// Called directly from a button press so Chrome can start the download with user activation.
export async function prepareChromeAI(signal: AbortSignal, onProgress: (progress: number) => void) {
  const session = await getLanguageModel()?.create({
    signal,
    monitor(monitor) {
      monitor.addEventListener('downloadprogress', (event) => {
        onProgress((event as ProgressEvent).loaded);
      });
    },
  });
  session?.destroy();
}

export async function promptChromeAI(
  input: string,
  responseConstraint: object,
  signal: AbortSignal,
): Promise<unknown> {
  const model = getLanguageModel();
  if (!model || signal.aborted) return null;

  let session: LanguageModelSession | undefined;
  try {
    if ((await model.availability()) !== 'available' || signal.aborted) return null;
    session = await model.create({ signal });
    const output = await session.prompt(input, { responseConstraint, signal });
    return signal.aborted ? null : JSON.parse(output);
  } catch {
    return null;
  } finally {
    session?.destroy();
  }
}
