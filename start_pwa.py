# -*- coding: utf-8 -*-
"""
start_pwa.py - KZ翻譯 PWA 本機輕量伺服器啟動腳本
因 PWA 的 Service Worker 與安裝功能需在 http://localhost 或 HTTPS 下運作，
此腳本會自動啟動本機靜態伺服器並於瀏覽器開啟應用程式。
"""

import http.server
import os
import socketserver
import sys
import threading
import webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))


class PwaRequestHandler(http.server.SimpleHTTPRequestHandler):
    """自訂靜態檔案處理器，補齊 .webmanifest 的標準 MIME 型別。"""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.svg': 'image/svg+xml',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)


def main():
    socketserver.TCPServer.allow_reuse_address = True
    url = f'http://localhost:{PORT}/index.html'
    with socketserver.TCPServer(('127.0.0.1', PORT), PwaRequestHandler) as httpd:
        print(f'KZ翻譯 PWA 已啟動：{url}')
        print('按下 Ctrl+C 可停止本機伺服器。')
        if '--no-open' not in sys.argv:
            threading.Timer(0.6, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\n已停止 KZ翻譯 PWA 本機伺服器。')


if __name__ == '__main__':
    main()
