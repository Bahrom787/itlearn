# Runner service: receives judge jobs from the backend and runs each one in a fresh,
# locked-down container built from image/Dockerfile (itlearn-sandbox:latest).
FROM python:3.12-alpine

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY runner.py .

# No Docker socket here: DOCKER_HOST points at sandbox-guard, which checks every call.
USER 65534:65534
EXPOSE 8100
CMD ["uvicorn", "runner:app", "--host", "0.0.0.0", "--port", "8100"]
