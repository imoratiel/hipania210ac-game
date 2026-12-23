# Node 22 LTS (sharp 0.35 needs Node >= 20.9; Node 18 is end-of-life)
FROM node:22-alpine

# Carpeta de trabajo dentro del contenedor
WORKDIR /app

# Copiamos los archivos de dependencias del servidor
COPY package*.json ./

# Instalamos las librerías exactas del lockfile, sin las de desarrollo
RUN npm ci --omit=dev

# Copiamos el resto del código del servidor
COPY . .

# Fallback vacío: el volumen de docker-compose monta el CHANGELOG.md real en runtime
RUN [ -f CHANGELOG.md ] || echo "# Changelog" > CHANGELOG.md

# Exponemos el puerto que usa tu app (ej. 3000)
EXPOSE 3000

# Comando para arrancar
CMD ["npm", "start"]
