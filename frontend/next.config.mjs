export default {
  async rewrites() {
    const origin = process.env.API_ORIGIN || 'http://127.0.0.1:8000'
    return ['events','tools','evaluate','query','seen/:id'].map(path=>({
      source:'/api/'+path, destination:origin+'/'+path
    }))
  }
}
