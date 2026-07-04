FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY && \
    npm install --no-proxy --registry=https://registry.npmmirror.com
COPY index.js ./
EXPOSE 3000
CMD ["node", "index.js"]
