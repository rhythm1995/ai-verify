# SPEC §6.1 — test-runner sandbox image. P1: requests + pytest + numpy/scipy (boundary/numeric tests).
FROM python:3.12-slim

# Bypass any inherited proxy env (the host's proxy isn't reachable from build);
# use a CN mirror for speed. --proxy "" overrides pip's http_proxy env.
RUN pip install --no-cache-dir --proxy "" \
      -i https://pypi.tuna.tsinghua.edu.cn/simple \
      requests pytest numpy scipy

WORKDIR /work
CMD ["python", "/work/test.py"]
