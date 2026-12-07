# 1. Base image: Node 24 (LTS), "alpine" = a small Linux, keeps the image light
FROM node:24-alpine

# 2. Working folder inside the container (cd /app)
WORKDIR /app

# 3. Copy only the package files first (they change rarely -> better caching)
COPY package.json package-lock.json ./

# 4. Install production packages only (exactly the versions in the lock file)
RUN npm ci --omit=dev

# 5. Now copy the rest of the app code (it changes often, so it comes later)
COPY . .

# 6. Run as the regular user provided by the node image instead of root (security)
USER node

# 7. Documentation: the app listens on port 3000 inside (opened with -p)
EXPOSE 3000

# 8. Run this when the container starts
CMD ["node", "server.js"]
