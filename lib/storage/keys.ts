// Write and retire only the namespace allocated by mediaObjectKey.
export function managedMediaKey(key: string) {
  return /^media\/(?:image|video|document)\/\d{4}\/(?:0[1-9]|1[0-2])\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|mp4|pdf)$/.test(key)
}
