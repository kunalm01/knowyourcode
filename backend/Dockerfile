FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN pip install --no-cache-dir uv && uv export --frozen --no-dev --no-emit-project -o req.txt && pip install --no-cache-dir -r req.txt && rm req.txt
COPY app ./app
COPY seed ./seed
RUN useradd --create-home runner && chown runner /app
USER runner
ENV PORT=8000 TRUSTED_PROXY_HOPS=1
CMD ["sh", "-c", "exec uvicorn --factory app.main:create_app --host 0.0.0.0 --port $PORT"]
