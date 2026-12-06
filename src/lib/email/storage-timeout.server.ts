// El cliente de Storage no trae tiempo límite: sin esto, un almacenamiento
// que no contesta deja colgado a quien envía y a la tarea de reintentos.

export const STORAGE_TIMEOUT_MS = 15_000;

/** Lo que devuelva la llamada, o lanza si tarda más del límite. */
export async function withStorageTimeout<Result>(
  call: PromiseLike<Result>,
): Promise<Result> {
  let timer: NodeJS.Timeout | undefined;
  const expiry = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("El almacenamiento no respondió a tiempo."));
    }, STORAGE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([call, expiry]);
  } finally {
    clearTimeout(timer);
  }
}
