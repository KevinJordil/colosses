# 1. On construit le jeu.
FROM node:26-alpine AS atelier
WORKDIR /jeu
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json index.html ./
COPY src ./src
RUN npm run build

# 2. On ne garde que la page et le serveur : aucun paquet à installer, donc rien à tenir à jour que Node.
FROM node:26-alpine
WORKDIR /jeu
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0
COPY server ./server
COPY --from=atelier /jeu/dist ./dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/etat').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
