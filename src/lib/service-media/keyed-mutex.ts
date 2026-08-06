export class KeyedMutex {
  private readonly tails = new Map<string, Promise<void>>();

  get activeKeyCount(): number {
    return this.tails.size;
  }

  async run<T>(key: string, action: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const slot = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => slot);
    this.tails.set(key, tail);

    await previous;
    try {
      return await action();
    } finally {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}
