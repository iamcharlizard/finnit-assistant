import type { OpenAPIObject } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import type { Request, Response } from 'express';

/**
 * Third-party scripts of the docs pages: exact versions from jsDelivr with
 * Subresource Integrity, so a changed file on the CDN is refused.
 */
const SCALAR = {
  src: 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.81.0/dist/browser/standalone.js',
  integrity:
    'sha384-DXupxC0wR1MllQMEexwTowkgKaBvZGJuwz+TU+7cHC09aC+q5vPMiJS2TW3GWjPN',
};
const GRAPHIQL_ASSETS = {
  css: {
    src: 'https://cdn.jsdelivr.net/npm/graphiql@3.9.0/graphiql.min.css',
    integrity:
      'sha384-QMux00XgRtwRLSYIY3kw2rj1ovk5AuuliAchk+HSQbqdbGFnz9GYuqIlOqxhwCE2',
  },
  scripts: [
    {
      src: 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js',
      integrity:
        'sha384-DGyLxAyjq0f9SPpVevD6IgztCFlnMF6oW/XQGmfe+IsZ8TqEiDrcHkMLKI6fiB/Z',
    },
    {
      src: 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js',
      integrity:
        'sha384-gTGxhz21lVGYNMcdJOyq01Edg0jhn/c22nsx0kyqP0TxaV5WVdsSH1fSDUf5YJj1',
    },
    {
      src: 'https://cdn.jsdelivr.net/npm/graphiql@3.9.0/graphiql.min.js',
      integrity:
        'sha384-8NGfVj4CVlqHajlZj+bPJT4thxPMHMJYn7DWK2CvtopLd02E7qsPHazniBYvVjOO',
    },
  ],
};

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BASE_STYLE =
  'body{font-family:system-ui,-apple-system,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;color:#1b1b1b;line-height:1.5}' +
  'a{color:#0b6bcb}li{margin:.5rem 0}small{color:#707070}' +
  '@media (prefers-color-scheme: dark){body{background:#11131e;color:#eee}a{color:#7cb8ff}small{color:#b2bac2}}';

/** `/docs`: what the signed-in user can open. */
export function indexPage(user: { email: string; isAdmin: boolean }): string {
  const internal = user.isAdmin
    ? '<h2>Internal (admins)</h2><ul>' +
      '<li><a href="/docs/internal">REST API</a> <small>every endpoint; access token from <code>signIn</code></small></li>' +
      '<li><a href="/docs/internal/graphql">GraphQL API</a> <small>schema reference and playground</small></li>' +
      '<li><a href="/docs/internal/openapi.json">openapi.json</a> · <a href="/docs/internal/graphql/schema.graphql">schema.graphql</a></li>' +
      '</ul>'
    : '';
  return (
    '<!doctype html><html><head><meta charset="utf-8"><title>Finnit API docs</title>' +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><style>${BASE_STYLE}</style></head><body>` +
    '<h1>Finnit API docs</h1>' +
    `<p><small>Signed in as ${escapeHtml(user.email)}. To sign out, close the browser.</small></p>` +
    '<h2>Developer API</h2><ul>' +
    '<li><a href="/docs/client">API reference</a> <small>try the endpoints with your API key (Ajustes → Desarrolladores)</small></li>' +
    '<li><a href="/docs/client/openapi.json">openapi.json</a></li></ul>' +
    internal +
    '</body></html>'
  );
}

/** A Scalar API reference page with the document embedded. */
export function scalarPage(options: {
  title: string;
  document: OpenAPIObject;
  securityScheme: 'apiKey' | 'jwt';
}): string {
  const render = apiReference({
    content: options.document,
    pageTitle: options.title,
    cdn: SCALAR.src,
    withDefaultFonts: false,
    hideClientButton: true,
    authentication: { preferredSecurityScheme: options.securityScheme },
  }) as (req: Request, res: Response) => void;
  let html = '';
  const capture = {
    type: () => ({
      send: (body: string) => {
        html = body;
      },
    }),
  };
  render({} as Request, capture as unknown as Response);
  return html.replace(
    `<script src="${SCALAR.src}"`,
    `<script src="${SCALAR.src}" integrity="${SCALAR.integrity}" crossorigin="anonymous"`,
  );
}

const GRAPHIQL_DEFAULT_QUERY = `# 1. Get an access token (no token needed for signIn):
#
#   mutation SignIn {
#     signIn(input: { email: "you@example.com", password: "…" }) {
#       accessToken
#     }
#   }
#
# 2. Paste the accessToken in "Access token" above. It lasts a short while;
#    sign in again when the API answers UNAUTHENTICATED.

query Me {
  me {
    id
    email
    name
  }
}
`;

/**
 * `/docs/internal/graphql`: GraphiQL with the schema the API serves from
 * memory (no introspection request), sending operations to `/graphql`
 * with the access token pasted on the page (kept only in this tab).
 */
export function graphiqlPage(): string {
  const scripts = GRAPHIQL_ASSETS.scripts
    .map(
      (s) =>
        `<script src="${s.src}" integrity="${s.integrity}" crossorigin="anonymous"></script>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Finnit GraphQL</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${GRAPHIQL_ASSETS.css.src}" integrity="${GRAPHIQL_ASSETS.css.integrity}" crossorigin="anonymous">
<style>
html,body{height:100%;margin:0}body{display:flex;flex-direction:column;font-family:system-ui,-apple-system,sans-serif}
#bar{display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;padding:.5rem 1rem;border-bottom:1px solid #ddd;font-size:14px}
#bar input{width:22rem;max-width:100%;padding:.3rem .5rem;font-family:monospace}
#bar small{color:#666}#graphiql{flex:1;min-height:0}
</style></head><body>
<div id="bar">
<a href="/docs">← Docs</a>
<label>Access token <input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="accessToken from signIn"></label>
<small>Run the <code>signIn</code> mutation (see the first tab), then paste its <code>accessToken</code> here.</small>
<a href="/docs/internal/graphql/schema.graphql">schema.graphql</a>
</div>
<div id="graphiql">Loading the schema…</div>
${scripts}
<script>
(function () {
  var tokenInput = document.getElementById('token');
  function fetcher(params) {
    var token = tokenInput.value.trim();
    var headers = { 'content-type': 'application/json', accept: 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token.replace(/^Bearer\\s+/i, '');
    return fetch('/graphql', {
      method: 'POST',
      credentials: 'omit',
      headers: headers,
      body: JSON.stringify(params),
    }).then(function (res) { return res.json(); });
  }
  fetch('/docs/internal/graphql/introspection.json', { credentials: 'same-origin' })
    .then(function (res) {
      if (!res.ok) throw new Error('Could not load the schema (' + res.status + ')');
      return res.json();
    })
    .then(function (schema) {
      ReactDOM.createRoot(document.getElementById('graphiql')).render(
        React.createElement(GraphiQL, {
          fetcher: fetcher,
          schema: schema,
          defaultQuery: ${JSON.stringify(GRAPHIQL_DEFAULT_QUERY)},
          shouldPersistHeaders: false,
        }),
      );
    })
    .catch(function (error) {
      document.getElementById('graphiql').textContent = error.message;
    });
})();
</script>
</body></html>`;
}
