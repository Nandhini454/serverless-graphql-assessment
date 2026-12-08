function App() {
  return (
    <div style={{ fontFamily: 'Arial', textAlign: 'center' }}>
      <h1>Serverless GraphQL Assessment</h1>
      <p>Frontend deployed on AWS with S3 and CloudFront</p>
      <p>API address: {import.meta.env.VITE_API_URL}</p>
    </div>
  )
}

export default App