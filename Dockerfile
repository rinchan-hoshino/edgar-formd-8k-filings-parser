FROM apify/actor-node:20

COPY package*.json ./
RUN npm --quiet set progress=false \
    && npm install --omit=optional \
    && echo "Installed NPM packages:" \
    && npm list --depth=0

COPY . ./
RUN npm run build

CMD ["npm", "start", "--silent"]
