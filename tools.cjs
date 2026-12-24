'use strict';
// Tools hooked gives the sessions it drives while the extension is on. `h.httpRequest` calls
// hooked's own API with the session's credentials.

module.exports = (h) => ({
  tools: [
    {
      name: 'example_notes',
      description: 'Lists the notes of the Example extension.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: () => h.httpRequest('GET', '/api/example'),
    },
  ],
});
