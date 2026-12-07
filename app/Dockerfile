# 1. Base image: Node 24 (LTS), "alpine" = chhota Linux, image halki rehti hai
FROM node:24-alpine

# 2. Container ke andar kaam karne ka folder (cd /app)
WORKDIR /app

# 3. Pehle sirf package files copy (yeh kam badalti hain -> cache ka faida)
COPY package.json package-lock.json ./

# 4. Sirf production packages install (lock file ke mutabiq, bilkul same versions)
RUN npm ci --omit=dev

# 5. Ab app ka baqi code copy (yeh zyada badalta hai, is liye neeche)
COPY . .

# 6. Root ke bajaye node image ka bana hua aam user (security)
USER node

# 7. Ittila: app andar port 3000 par chalti hai (port -p se khulta hai)
EXPOSE 3000

# 8. Container start hone par yeh chale
CMD ["node", "server.js"]
