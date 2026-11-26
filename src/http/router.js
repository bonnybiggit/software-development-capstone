function segments(pathname) {
  return pathname.split('/').slice(1).map(decodeURIComponent);
}

export function createRouter() {
  const routes = [];

  return {
    add(method, pattern, handler) {
      routes.push({ method, parts: segments(pattern), handler });
    },

    match(method, pathname) {
      const values = segments(pathname);
      for (const route of routes) {
        if (route.method !== method || route.parts.length !== values.length) continue;

        const params = Object.create(null);
        const matched = route.parts.every((part, index) => {
          if (!part.startsWith(':')) return part === values[index];
          if (values[index] === '') return false;
          params[part.slice(1)] = values[index];
          return true;
        });
        if (matched) return { handler: route.handler, params };
      }
      return undefined;
    },
  };
}
