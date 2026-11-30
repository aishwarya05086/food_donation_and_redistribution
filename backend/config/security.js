function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is required. Configure a random secret in backend/.env.');
  }
  if (Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes. Generate a random secret and update backend/.env.');
  }
  return secret;
}

function validateSecurityEnvironment() {
  getJwtSecret();

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    throw new Error('ADMIN_PASSWORD is required. Set a unique administrator password in backend/.env.');
  }
  if (adminPassword.length < 16) {
    throw new Error('ADMIN_PASSWORD must be at least 16 characters long.');
  }
}

module.exports = {
  getJwtSecret,
  validateSecurityEnvironment
};
