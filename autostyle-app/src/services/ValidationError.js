
class ValidationError extends Error {
  constructor(campos) {
    super('Datos invalidos');
    this.status = 400;
    this.campos = campos; // ejemplo: { telefono: "El telefono es obligatorio" }
  }
}

module.exports = ValidationError;
