export default {
  async headers() {
    return [{source:'/:path*',headers:[
      {key:'Referrer-Policy',value:'no-referrer'},
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'X-Frame-Options',value:'DENY'}
    ]}]
  },
  async rewrites() {
    const origin = (process.env.API_ORIGIN || 'http://127.0.0.1:8000').replace(/\/+$/, '')
    if (process.env.VERCEL && process.env.API_ORIGIN && !origin.startsWith('https://')) {
      throw Error('Vercel API_ORIGIN must use HTTPS')
    }
    return ['health/live','health/ready','health/workers','events','tools','evaluate','query','seen/:id','bi/:path*'].map(path=>({
      source:'/api/'+path, destination:origin+'/'+path
    }))
  }
}
