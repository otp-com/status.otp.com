export class ProbeError extends Error {
  constructor(kind) {
    super(kind);
    this.name = 'ProbeError';
    this.kind = kind;
  }
}

export class MissingEnvError extends Error {
  constructor(names) {
    super(`Missing required environment variable(s): ${names.join(', ')}`);
    this.name = 'MissingEnvError';
  }
}
