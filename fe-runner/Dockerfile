# SPEC-FE §3 — FE test-runner. Builds on the Playwright image (browsers preinstalled),
# adds the Python playwright pip package so `from playwright.sync_api import ...` works.
FROM mcr.microsoft.com/playwright/python:v1.49.0-noble
RUN unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY && \
    python3 -m pip install --no-cache-dir \
      --proxy "" -i https://pypi.tuna.tsinghua.edu.cn/simple playwright==1.49.*
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# C14 + C16: ship the FE runtime (auth injection + artifact capture) on PYTHONPATH.
COPY aiverify_runtime.py /app/aiverify_runtime.py
ENV PYTHONPATH=/app
WORKDIR /work
CMD ["python3", "/work/test.py"]
