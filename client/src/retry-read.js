// Retry only interrupted reads. Never replay a write or an HTTP error.
export async function retryRead(read, onRetry = () => {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (
        attempt >= 2 ||
        error.name === "AbortError" ||
        !(
          error instanceof TypeError ||
          ["ECONNREFUSED", "ECONNRESET"].includes(error.code)
        )
      )
        throw error;
      onRetry();
      await new Promise((resolve) =>
        setTimeout(resolve, (500 + Math.random() * 1500) * 2 ** attempt),
      );
    }
  }
}
