// Restore DOM-compatible untyped .json() return type when .cloudflare/types
// (where Body.json<T>() defaults T to unknown) is included alongside lib.dom.
interface Request<
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  CfHostMetadata = unknown,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  Cf = CfProperties<CfHostMetadata>,
> {
  json(): Promise<any>;
}

interface Response {
  json(): Promise<any>;
}
