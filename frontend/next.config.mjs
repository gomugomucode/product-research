export default {
  async rewrites() {
    return [{source: '/api/events', destination: (process.env.API_ORIGIN || 'http://127.0.0.1:8000') + '/events'}]
  }
}
