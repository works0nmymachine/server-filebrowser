FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libseccomp2 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py redirect.py security.py .
COPY static/ static/
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 1000:1000
ENTRYPOINT ["python","-m","uvicorn","app:app","--host","0.0.0.0","--port","8443","--no-proxy-headers","--ssl-keyfile","/tls/key.pem","--ssl-certfile","/tls/cert.pem","--limit-concurrency","32"]
