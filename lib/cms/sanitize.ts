import sanitizeHtml from "sanitize-html"

export function sanitizeCmsHtml(dirty: string) {
  return sanitizeHtml(dirty, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "figure", "figcaption"]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      img: ["src", "alt", "width", "height", "decoding", "loading"],
      a: ["href", "name", "target", "rel"],
    },
    transformTags: {
      img: sanitizeHtml.simpleTransform("img", { loading: "lazy", decoding: "async" }),
    },
    allowedSchemes: ["http", "https", "mailto"],
  })
}
