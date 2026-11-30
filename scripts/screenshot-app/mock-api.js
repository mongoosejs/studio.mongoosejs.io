'use strict';

// Stubbed backend for generating homepage screenshots (see scripts/screenshots.js).
// The real Mongoose Studio frontend (app.js) runs unmodified; this file
// intercepts its HTTP requests and answers them with sample data, so it never
// talks to a real database or to the mothership.
//
// It must load before app.js.

(function() {
  const config = window.MONGOOSE_STUDIO_CONFIG;

  // ---- Storage ----
  // Keep the access token, theme, and recent pages in memory so every run
  // starts from the same state.
  // scripts/screenshots.js can seed extra settings (like the documents output type)
  // through window.__previewStorage.
  const memory = new Map([
    ['_mongooseStudioAccessToken', 'preview-token'],
    ['studio-theme', 'light'],
    ...Object.entries(window.__previewStorage || {})
  ]);
  const memoryStorage = {
    getItem: key => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => { memory.set(key, String(value)); },
    removeItem: key => { memory.delete(key); },
    clear: () => { memory.clear(); },
    key: index => Array.from(memory.keys())[index] ?? null,
    get length() {
      return memory.size;
    }
  };
  Object.defineProperty(window, 'localStorage', { value: memoryStorage });

  // ---- Sample data ----

  const now = Date.now();
  const daysAgo = days => new Date(now - days * 86400000).toISOString();

  function path(name, instance, extra) {
    return { instance, path: name, ref: null, required: undefined, enum: undefined, ...extra };
  }

  const organizationIds = ['64f8e2c9b7a1d3e5f7091a01', '64f8e2c9b7a1d3e5f7091a02', '64f8e2c9b7a1d3e5f7091a03'];
  const userIds = [
    '64f8e2c9b7a1d3e5f7092b01', '64f8e2c9b7a1d3e5f7092b02', '64f8e2c9b7a1d3e5f7092b03',
    '64f8e2c9b7a1d3e5f7092b04', '64f8e2c9b7a1d3e5f7092b05', '64f8e2c9b7a1d3e5f7092b06',
    '64f8e2c9b7a1d3e5f7092b07', '64f8e2c9b7a1d3e5f7092b08'
  ];
  const productIds = ['64f8e2c9b7a1d3e5f7093c01', '64f8e2c9b7a1d3e5f7093c02', '64f8e2c9b7a1d3e5f7093c03', '64f8e2c9b7a1d3e5f7093c04'];

  const organizations = [
    { _id: organizationIds[0], name: 'Acme Corp', plan: 'enterprise', createdAt: daysAgo(400) },
    { _id: organizationIds[1], name: 'Globex', plan: 'growth', createdAt: daysAgo(210) },
    { _id: organizationIds[2], name: 'Initech', plan: 'starter', createdAt: daysAgo(90) }
  ];

  const users = [
    ['Taylor Kim', 'taylor@acme.io', 'admin', 0, 2],
    ['Jordan Lee', 'jordan@acme.io', 'member', 0, 5],
    ['Casey Park', 'casey@globex.com', 'editor', 1, 1],
    ['Riley Chen', 'riley@globex.com', 'member', 1, 9],
    ['Morgan Diaz', 'morgan@initech.com', 'admin', 2, 3],
    ['Avery Patel', 'avery@acme.io', 'editor', 0, 12],
    ['Quinn Rivera', 'quinn@initech.com', 'member', 2, 0],
    ['Harper Nguyen', 'harper@globex.com', 'member', 1, 6]
  ].map(([name, email, role, org, updated], i) => ({
    _id: userIds[i],
    name,
    email,
    role,
    organization: organizationIds[org],
    createdAt: daysAgo(300 - i * 31),
    updatedAt: daysAgo(updated)
  }));

  const products = [
    { _id: productIds[0], name: 'Starter Kit', sku: 'SK-100', price: 49, inStock: true, createdAt: daysAgo(380) },
    { _id: productIds[1], name: 'Pro Bundle', sku: 'PB-200', price: 199, inStock: true, createdAt: daysAgo(250) },
    { _id: productIds[2], name: 'Enterprise License', sku: 'EL-900', price: 1299, inStock: true, createdAt: daysAgo(180) },
    { _id: productIds[3], name: 'Support Add-on', sku: 'SA-050', price: 99, inStock: false, createdAt: daysAgo(60) }
  ];

  const orderStatuses = ['pending', 'paid', 'shipped', 'refunded'];
  const orders = Array.from({ length: 10 }, (_, i) => {
    const product = products[i % products.length];
    const quantity = (i % 3) + 1;
    return {
      _id: '64f8e2c9b7a1d3e5f7094d' + String(i + 1).padStart(2, '0'),
      customer: userIds[(i * 3) % userIds.length],
      product: product._id,
      quantity,
      total: product.price * quantity,
      status: orderStatuses[(i * 7) % orderStatuses.length],
      createdAt: daysAgo(i * 4 + 1)
    };
  });

  const timestamps = {
    createdAt: path('createdAt', 'Date'),
    updatedAt: path('updatedAt', 'Date')
  };

  const modelSchemaPaths = {
    User: {
      _id: path('_id', 'ObjectId'),
      name: path('name', 'String', { required: true }),
      email: path('email', 'String', { required: true }),
      role: path('role', 'String', { enum: ['admin', 'editor', 'member'] }),
      organization: path('organization', 'ObjectId', { ref: 'Organization' }),
      ...timestamps,
      __v: path('__v', 'Number')
    },
    Order: {
      _id: path('_id', 'ObjectId'),
      customer: path('customer', 'ObjectId', { ref: 'User', required: true }),
      product: path('product', 'ObjectId', { ref: 'Product', required: true }),
      quantity: path('quantity', 'Number'),
      total: path('total', 'Number'),
      status: path('status', 'String', { enum: orderStatuses }),
      createdAt: path('createdAt', 'Date'),
      __v: path('__v', 'Number')
    },
    Product: {
      _id: path('_id', 'ObjectId'),
      name: path('name', 'String', { required: true }),
      sku: path('sku', 'String'),
      price: path('price', 'Number'),
      inStock: path('inStock', 'Boolean'),
      createdAt: path('createdAt', 'Date'),
      __v: path('__v', 'Number')
    },
    Organization: {
      _id: path('_id', 'ObjectId'),
      name: path('name', 'String', { required: true }),
      plan: path('plan', 'String', { enum: ['starter', 'growth', 'enterprise'] }),
      createdAt: path('createdAt', 'Date'),
      __v: path('__v', 'Number')
    }
  };

  const docsByModel = { User: users, Order: orders, Product: products, Organization: organizations };

  // Workspace team shown in the "Access management" screenshot.
  // Initials avatars, so screenshots don't load images from anywhere else.
  function avatar(name, color) {
    const initials = name.split(' ').map(part => part[0]).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/>` +
      `<text x="32" y="41" font-family="Inter, Arial, sans-serif" font-size="24" font-weight="600" fill="#fff" text-anchor="middle">${initials}</text></svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  const teamUsers = [
    ['u-owner', 'Taylor Kim', 'taylor@acme.io', 'taylorkim', '#7F1D2B'],
    ['u-admin', 'Jordan Lee', 'jordan@acme.io', 'jlee', '#526C86'],
    ['u-member', 'Casey Park', 'casey@acme.io', 'caseyp', '#287F77'],
    ['u-readonly', 'Riley Chen', 'riley@acme.io', 'rchen', '#8A6D3B'],
    ['u-dashboards', 'Morgan Diaz', 'morgan@acme.io', 'mdiaz', '#5B4B8A']
  ].map(([_id, name, email, githubUsername, color]) => ({ _id, name, email, githubUsername, picture: avatar(name, color) }));
  const workspace = {
    _id: 'preview-workspace',
    name: 'Acme',
    subscriptionTier: 'pro',
    members: [
      { userId: 'u-owner', roles: ['owner'] },
      { userId: 'u-admin', roles: ['admin'] },
      { userId: 'u-member', roles: ['member'] },
      { userId: 'u-readonly', roles: ['readonly'] },
      { userId: 'u-dashboards', roles: ['dashboards'] }
    ]
  };
  const invitations = [
    { _id: 'inv-1', email: 'avery@acme.io', githubUsername: null, roles: ['member'] }
  ];

  // ---- Filtering ----
  // Supports simple `{ field: value }` filters typed into the search bar.
  // Deliberately a tiny parser rather than evaluating the search text.
  function filterDocs(docs, searchText) {
    if (typeof searchText !== 'string' || searchText.trim() === '') {
      return docs;
    }
    const conditions = [];
    const pattern = /([A-Za-z_$][\w.$]*)\s*:\s*(?:'([^']*)'|"([^"]*)"|([^,}\s]+))/g;
    for (const match of searchText.matchAll(pattern)) {
      conditions.push([match[1], match[2] ?? match[3] ?? match[4]]);
    }
    return docs.filter(doc => conditions.every(([key, value]) => String(doc[key]) === value));
  }

  // ---- Handlers ----

  const studioHandlers = {
    getCapabilities: () => ({ supportsChangeStreams: false, supportsTransactions: false, supportsAI: true }),
    status: () => ({ nodeEnv: 'production' }),
    'Model.listModels': () => ({
      models: Object.keys(modelSchemaPaths),
      modelSchemaPaths,
      readyState: 1
    }),
    'Model.getEstimatedDocumentCounts': () => ({
      counts: Object.fromEntries(Object.entries(docsByModel).map(([model, docs]) => [model, docs.length]))
    }),
    'Model.getDocuments': params => {
      const docs = filterDocs(docsByModel[params.model] || [], params.searchText);
      return {
        docs,
        schemaPaths: modelSchemaPaths[params.model] || {},
        suggestedFields: [],
        numDocs: docs.length
      };
    },
    'Model.getDocument': params => {
      const docs = docsByModel[params.model] || [];
      return {
        doc: docs.find(doc => doc._id === params.documentId) || docs[0] || {},
        schemaPaths: modelSchemaPaths[params.model] || {},
        virtualPaths: []
      };
    },
    'Model.getCollectionInfo': params => ({
      info: {
        capped: false,
        size: 4096,
        totalIndexSize: 4096,
        indexCount: 1,
        documentCount: (docsByModel[params.model] || []).length,
        hasCollation: false,
        collation: null
      }
    }),
    'Model.getIndexes': () => ({
      mongoDBIndexes: [{ v: 2, key: { _id: 1 }, name: '_id_' }],
      schemaIndexes: [],
      diffIndexes: { toCreate: [], toDrop: [] }
    }),
    'Dashboard.getDashboards': () => ({ dashboards: [] }),
    'ChatThread.listChatThreads': () => ({ chatThreads: [] }),
    'Task.getTasks': () => ({ tasks: [] })
  };

  const ownerUser = teamUsers[0];
  const mothershipHandlers = {
    me: () => ({ user: ownerUser, roles: ['owner'] }),
    getWorkspaceTeam: () => ({ workspace, users: teamUsers, invitations }),
    // Edits only change the in-memory sample data.
    updateWorkspaceMember: params => {
      const member = workspace.members.find(m => m.userId === params.userId);
      if (member) {
        member.roles = params.roles;
      }
      return { workspace, users: teamUsers };
    },
    removeFromWorkspace: params => {
      workspace.members = workspace.members.filter(m => m.userId !== params.userId);
      const index = teamUsers.findIndex(user => user._id === params.userId);
      if (index !== -1) {
        teamUsers.splice(index, 1);
      }
      return { workspace, users: teamUsers };
    },
    getWorkspaceCustomerPortalLink: () => ({ url: null }),
    inviteToWorkspace: params => {
      const invitation = { _id: 'inv-' + Date.now(), email: params.email ?? null, githubUsername: params.githubUsername ?? null, roles: params.roles ?? ['member'] };
      invitations.push(invitation);
      return { invitation };
    }
  };

  function respond(url, body) {
    let params = {};
    try {
      params = body ? JSON.parse(body) : {};
    } catch (err) {
      params = {};
    }

    if (url.startsWith(config.mothershipUrl + '/')) {
      const name = url.slice(config.mothershipUrl.length + 1).split('?')[0];
      const handler = mothershipHandlers[name];
      if (!handler) {
        console.warn('[screenshot-app] Unhandled mothership call', name, params);
      }
      return handler ? handler(params) : {};
    }

    const handler = studioHandlers[params.action];
    if (!handler) {
      console.warn('[screenshot-app] Unhandled API action', params.action, params);
    }
    return handler ? handler(params) : {};
  }

  function isStubbed(url) {
    return url === config.baseURL || url.startsWith(config.baseURL + '?') || url.startsWith(config.mothershipUrl + '/');
  }

  // ---- XMLHttpRequest interception (axios uses XHR) ----

  const RealXHR = window.XMLHttpRequest;

  function PreviewXHR() {
    this._real = null;
    this._listeners = {};
    this._headers = {};
    this.readyState = 0;
    this.status = 0;
    this.statusText = '';
    this.responseText = '';
    this.response = '';
    this.responseType = '';
    this.responseURL = '';
    this.timeout = 0;
    this.withCredentials = false;
    this.upload = { addEventListener() {}, removeEventListener() {} };
  }

  PreviewXHR.prototype.open = function(method, url) {
    this._url = new URL(url, window.location.href).pathname + new URL(url, window.location.href).search;
    this._rawUrl = url;
    this._method = method;
    this.readyState = 1;
  };
  PreviewXHR.prototype.setRequestHeader = function(key, value) {
    this._headers[key] = value;
  };
  PreviewXHR.prototype.addEventListener = function(type, listener) {
    (this._listeners[type] = this._listeners[type] || []).push(listener);
  };
  PreviewXHR.prototype.removeEventListener = function(type, listener) {
    this._listeners[type] = (this._listeners[type] || []).filter(l => l !== listener);
  };
  PreviewXHR.prototype._emit = function(type) {
    const event = { type, target: this, currentTarget: this };
    if (typeof this['on' + type] === 'function') {
      this['on' + type](event);
    }
    (this._listeners[type] || []).forEach(listener => listener.call(this, event));
  };
  PreviewXHR.prototype.getAllResponseHeaders = function() {
    return 'content-type: application/json\r\n';
  };
  PreviewXHR.prototype.getResponseHeader = function(name) {
    return name.toLowerCase() === 'content-type' ? 'application/json' : null;
  };
  PreviewXHR.prototype.abort = function() {};
  PreviewXHR.prototype.send = function(body) {
    if (!isStubbed(this._url)) {
      // Anything else (there shouldn't be anything else) goes to the network.
      const real = new RealXHR();
      real.open(this._method, this._rawUrl);
      Object.entries(this._headers).forEach(([key, value]) => real.setRequestHeader(key, value));
      real.onreadystatechange = () => {
        this.readyState = real.readyState;
        if (real.readyState === 4) {
          this.status = real.status;
          this.statusText = real.statusText;
          this.responseText = real.responseText;
          this.response = real.response;
        }
        this._emit('readystatechange');
        if (real.readyState === 4) {
          this._emit('load');
          this._emit('loadend');
        }
      };
      real.send(body);
      return;
    }

    const json = JSON.stringify(respond(this._url, body));
    setTimeout(() => {
      this.readyState = 4;
      this.status = 200;
      this.statusText = 'OK';
      this.responseText = json;
      this.response = this.responseType === 'json' ? JSON.parse(json) : json;
      this.responseURL = this._rawUrl;
      this._emit('readystatechange');
      this._emit('load');
      this._emit('loadend');
    }, 20);
  };

  window.XMLHttpRequest = PreviewXHR;

  // ---- fetch interception (exports and SSE use fetch) ----

  const realFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {
    const url = new URL(typeof input === 'string' ? input : input.url, window.location.href);
    const relative = url.pathname + url.search;
    if (!isStubbed(relative)) {
      return realFetch(input, init);
    }
    const params = Object.fromEntries(url.searchParams.entries());
    const body = init?.body ?? JSON.stringify(params);
    return Promise.resolve(new Response(JSON.stringify(respond(relative, body)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    }));
  };
})();
