import { randomBytes, createHash } from 'node:crypto'
const token = randomBytes(32).toString('base64url')
console.log(`Access token (give securely to one user): ${token}`)
console.log(`SHA-256 hash (add to ACCESS_TOKEN_HASHES): ${createHash('sha256').update(token).digest('hex')}`)
