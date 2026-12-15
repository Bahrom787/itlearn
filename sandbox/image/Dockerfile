# Image in which learner code runs: Python 3.12, Node.js 22, git, bash and the ITLearn judge.
# Build context is ./sandbox (see docker-compose.yml). At run time the container has no network,
# a read-only root filesystem, no capabilities and runs as uid 65534.
# python:3.12-bookworm already contains git and bash, so the build needs only Docker Hub, npm and PyPI.
FROM node:22-bookworm-slim AS judge-deps
WORKDIR /opt/judge
COPY judge/package.json judge/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && rm -rf /root/.npm

FROM python:3.12-bookworm
COPY --from=judge-deps /usr/local/bin/node /usr/local/bin/node
COPY judge/requirements.txt /tmp/judge-requirements.txt
RUN pip install --no-cache-dir -r /tmp/judge-requirements.txt && rm /tmp/judge-requirements.txt \
 && node --version && git --version && bash --version | head -1 \
 && mkdir -p /workspace && chown 65534:65534 /workspace
COPY --from=judge-deps /opt/judge/node_modules /opt/judge/node_modules
COPY judge/judge.py judge/py_child.py judge/js_child.cjs /opt/judge/
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 JUDGE_NODE_MODULES=/opt/judge/node_modules
WORKDIR /workspace
USER 65534:65534
CMD ["python3", "/opt/judge/judge.py"]
