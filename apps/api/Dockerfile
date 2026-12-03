# Kinetic backend API
# Build from the repository root (the API serves agent files from apps/agent/ and images/jupyter/):
#   docker build -f apps/api/Dockerfile -t kinetic-backend .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY apps/api/requirements.txt apps/api/requirements.txt
RUN pip install --no-cache-dir -r apps/api/requirements.txt

COPY apps/api/ apps/api/
COPY apps/agent/agent.py apps/agent/requirements.txt apps/agent/
COPY apps/agent/kinetic_agent/ apps/agent/kinetic_agent/
COPY apps/agent/gpushare_mount/ apps/agent/gpushare_mount/
COPY images/jupyter/Dockerfile images/jupyter/Dockerfile

RUN useradd --create-home --uid 10001 kinetic && chown -R kinetic /app
USER kinetic

WORKDIR /app/apps/api
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--no-access-log"]
