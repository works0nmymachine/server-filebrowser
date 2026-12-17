FROM copyparty/ac:1.20.29@sha256:49ce86721f5506dbc4338c565a9a078c93d3ea5d582bfce6b2f0575cffa7b9b1 AS upstream
FROM upstream
WORKDIR /usr/lib/python3.14/site-packages/copyparty/web
COPY --from=upstream /usr/lib/python3.14/site-packages/copyparty/web/browser.html classic.html
COPY --chmod=644 ui/index.html browser.html
COPY --chmod=644 ui/explorer.css ui/explorer.js ui/theme.js ./
COPY --chmod=644 start.py /start.py
WORKDIR /cfg
ENTRYPOINT ["/usr/bin/python3","-I","/start.py"]
