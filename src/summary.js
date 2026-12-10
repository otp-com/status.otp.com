export function summarize(statusDocument, fileCount) {
  return [
    `overall: ${statusDocument.overall.status}`,
    ...statusDocument.components.map((component) => `${component.id}: ${component.status}`),
    `files: ${fileCount}`,
  ];
}
