export function isListed(component) {
  return component.listed !== false;
}

export function listedComponents(components) {
  return components.filter(isListed);
}
