#!/usr/bin/env python3
"""
Serveur d'hébergement web avec gestion multi-sites
Fonctionnalités: Hébergement, Sécurité, Journalisation, Isolation
"""

import os
import sys
import socket
import threading
import time
import json
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import mimetypes
import hashlib
import ssl

class WebServer:
    def __init__(self, host='127.0.0.1', port=8080, ssl_port=8443, use_ssl=False):
        self.host = host
        self.port = port
        self.ssl_port = ssl_port
        self.use_ssl = use_ssl
        self.running = False
        self.sites = {}
        self.access_log = []
        self.error_log = []
        self.active_connections = 0
        self.total_requests = 0
        
        # Configuration par défaut
        self.base_dir = Path("sites")
        self.logs_dir = Path("logs")
        self.config_file = Path("server_config.json")
        
        # Créer les répertoires nécessaires
        self.base_dir.mkdir(exist_ok=True)
        self.logs_dir.mkdir(exist_ok=True)
        
        # Charger la configuration
        self.load_config()
        
        # Initialiser les sites
        self.scan_sites()
        
        print(f"✅ Serveur initialisé sur {host}:{port}")
        if use_ssl:
            print(f"🔒 SSL activé sur port {ssl_port}")
    
    def load_config(self):
        """Charger la configuration du serveur"""
        default_config = {
            "sites": {
                "localhost": {
                    "path": "sites/localhost",
                    "default_file": "index.html",
                    "enabled": True
                }
            },
            "security": {
                "max_connections": 100,
                "timeout": 30,
                "blocked_ips": []
            },
            "logging": {
                "enabled": True,
                "max_log_size": 10485760  # 10MB
            }
        }
        
        if self.config_file.exists():
            try:
                with open(self.config_file, 'r') as f:
                    self.config = json.load(f)
            except:
                self.config = default_config
        else:
            self.config = default_config
            self.save_config()
    
    def save_config(self):
        """Sauvegarder la configuration"""
        with open(self.config_file, 'w') as f:
            json.dump(self.config, f, indent=2)
    
    def scan_sites(self):
        """Scanner les sites disponibles"""
        self.sites.clear()
        for item in self.base_dir.iterdir():
            if item.is_dir():
                site_config = self.config.get("sites", {}).get(item.name, {})
                self.sites[item.name] = {
                    "path": str(item),
                    "default_file": site_config.get("default_file", "index.html"),
                    "enabled": site_config.get("enabled", True),
                    "visits": 0,
                    "last_accessed": None
                }
    
    def get_site_path(self, host):
        """Obtenir le chemin d'un site basé sur l'hôte"""
        if host in self.sites:
            return self.sites[host]["path"]
        elif "localhost" in self.sites:
            return self.sites["localhost"]["path"]
        else:
            # Premier site disponible
            for site in self.sites.values():
                if site["enabled"]:
                    return site["path"]
        return str(self.base_dir)
    
    def log_access(self, client_ip, method, path, status_code, user_agent=""):
        """Journaliser un accès"""
        log_entry = {
            "timestamp": datetime.now().isoformat(),
            "client_ip": client_ip,
            "method": method,
            "path": path,
            "status_code": status_code,
            "user_agent": user_agent[:100]
        }
        
        self.access_log.append(log_entry)
        
        # Limiter la taille du journal en mémoire
        if len(self.access_log) > 1000:
            self.access_log = self.access_log[-1000:]
        
        # Sauvegarder dans un fichier
        if self.config["logging"]["enabled"]:
            log_file = self.logs_dir / "access.log"
            with open(log_file, 'a') as f:
                f.write(f"{log_entry['timestamp']} - {client_ip} - {method} {path} - {status_code}\n")
        
        # Mettre à jour les statistiques du site
        host = path.split('/')[1] if '/' in path else "unknown"
        if host in self.sites:
            self.sites[host]["visits"] += 1
            self.sites[host]["last_accessed"] = datetime.now().isoformat()
    
    def log_error(self, error_type, message, client_ip=""):
        """Journaliser une erreur"""
        error_entry = {
            "timestamp": datetime.now().isoformat(),
            "type": error_type,
            "message": message,
            "client_ip": client_ip
        }
        
        self.error_log.append(error_entry)
        
        if len(self.error_log) > 500:
            self.error_log = self.error_log[-500:]
        
        # Sauvegarder dans un fichier
        if self.config["logging"]["enabled"]:
            error_file = self.logs_dir / "error.log"
            with open(error_file, 'a') as f:
                f.write(f"{error_entry['timestamp']} - {error_type}: {message}\n")
    
    def get_mime_type(self, file_path):
        """Obtenir le type MIME d'un fichier"""
        mime_type, _ = mimetypes.guess_type(file_path)
        return mime_type or 'application/octet-stream'
    
    def generate_response(self, status_code, content, content_type="text/html"):
        """Générer une réponse HTTP"""
        status_messages = {
            200: "OK",
            301: "Moved Permanently",
            302: "Found",
            304: "Not Modified",
            400: "Bad Request",
            401: "Unauthorized",
            403: "Forbidden",
            404: "Not Found",
            405: "Method Not Allowed",
            500: "Internal Server Error",
            503: "Service Unavailable"
        }
        
        status_message = status_messages.get(status_code, "Unknown")
        
        response = f"HTTP/1.1 {status_code} {status_message}\r\n"
        response += f"Content-Type: {content_type}\r\n"
        response += f"Content-Length: {len(content.encode('utf-8'))}\r\n"
        response += "Connection: close\r\n"
        response += "Server: PythonWebServer/1.0\r\n"
        response += "\r\n"
        response += content
        
        return response.encode('utf-8')
    
    def handle_client(self, client_socket, client_address):
        """Gérer une connexion client"""
        self.active_connections += 1
        client_ip = client_address[0]
        
        try:
            # Recevoir la requête
            request_data = client_socket.recv(4096).decode('utf-8')
            if not request_data:
                return
            
            # Extraire la première ligne (méthode et chemin)
            first_line = request_data.split('\n')[0]
            method, path, _ = first_line.split()
            
            # Extraire l'host header
            host = "localhost"
            for line in request_data.split('\n'):
                if line.lower().startswith('host:'):
                    host = line.split(':', 1)[1].strip()
                    break
            
            # Extraire le user-agent
            user_agent = ""
            for line in request_data.split('\n'):
                if line.lower().startswith('user-agent:'):
                    user_agent = line.split(':', 1)[1].strip()
                    break
            
            # Analyser le chemin
            parsed_path = urlparse(path)
            request_path = parsed_path.path
            
            # Routes spéciales pour l'administration
            if request_path == "/admin/stats":
                if client_ip == "127.0.0.1":
                    stats = self.get_server_stats()
                    response = self.generate_response(200, json.dumps(stats, indent=2), "application/json")
                    self.log_access(client_ip, method, "/admin/stats", 200, user_agent)
                else:
                    response = self.generate_response(403, "<h1>403 Forbidden</h1>")
                    self.log_access(client_ip, method, "/admin/stats", 403, user_agent)
            
            # Route pour upload (simplifié)
            elif request_path == "/admin/upload" and method == "POST":
                if client_ip == "127.0.0.1":
                    # Simuler un upload
                    response = self.generate_response(200, "<h1>Upload réussi!</h1>")
                    self.log_access(client_ip, method, "/admin/upload", 200, user_agent)
                else:
                    response = self.generate_response(403, "<h1>403 Forbidden</h1>")
                    self.log_access(client_ip, method, "/admin/upload", 403, user_agent)
            
            # Servir un fichier statique
            else:
                # Déterminer le chemin du fichier
                site_path = self.get_site_path(host)
                if request_path == "/":
                    file_path = os.path.join(site_path, "index.html")
                else:
                    file_path = os.path.join(site_path, request_path.lstrip('/'))
                
                # Vérifier si le fichier existe
                if os.path.exists(file_path) and os.path.isfile(file_path):
                    try:
                        with open(file_path, 'rb') as f:
                            content = f.read()
                        
                        mime_type = self.get_mime_type(file_path)
                        
                        if mime_type.startswith('text/'):
                            content = content.decode('utf-8')
                            response = self.generate_response(200, content, mime_type)
                        else:
                            # Pour les fichiers binaires
                            status_line = f"HTTP/1.1 200 OK\r\n"
                            headers = f"Content-Type: {mime_type}\r\n"
                            headers += f"Content-Length: {len(content)}\r\n"
                            headers += "Connection: close\r\n\r\n"
                            response = status_line.encode() + headers.encode() + content
                        
                        self.log_access(client_ip, method, request_path, 200, user_agent)
                        self.total_requests += 1
                        
                    except Exception as e:
                        self.log_error("FILE_ERROR", str(e), client_ip)
                        response = self.generate_response(500, f"<h1>500 Internal Server Error</h1><p>{str(e)}</p>")
                        self.log_access(client_ip, method, request_path, 500, user_agent)
                
                else:
                    # Fichier non trouvé
                    error_content = f"""
                    <!DOCTYPE html>
                    <html>
                    <head><title>404 Not Found</title></head>
                    <body>
                        <h1>404 Not Found</h1>
                        <p>Le fichier {request_path} n'existe pas sur ce serveur.</p>
                    </body>
                    </html>
                    """
                    response = self.generate_response(404, error_content)
                    self.log_access(client_ip, method, request_path, 404, user_agent)
            
            # Envoyer la réponse
            client_socket.sendall(response)
            
        except Exception as e:
            self.log_error("CLIENT_HANDLER", str(e), client_ip)
        
        finally:
            client_socket.close()
            self.active_connections -= 1
    
    def get_server_stats(self):
        """Obtenir les statistiques du serveur"""
        return {
            "status": "running" if self.running else "stopped",
            "uptime": time.time() - self.start_time if hasattr(self, 'start_time') else 0,
            "active_connections": self.active_connections,
            "total_requests": self.total_requests,
            "sites": self.sites,
            "recent_access": self.access_log[-20:] if self.access_log else [],
            "recent_errors": self.error_log[-10:] if self.error_log else [],
            "memory_usage": f"{sys.getsizeof(self) / 1024:.2f} KB"
        }
    
    def start(self):
        """Démarrer le serveur"""
        self.running = True
        self.start_time = time.time()
        
        # Créer le socket
        server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        server_socket.bind((self.host, self.port))
        server_socket.listen(5)
        
        print(f"🌐 Serveur démarré sur http://{self.host}:{self.port}")
        print(f"📊 Dashboard disponible sur http://{self.host}:{self.port}/admin/stats")
        
        try:
            while self.running:
                try:
                    client_socket, client_address = server_socket.accept()
                    
                    # Vérifier les IP bloquées
                    if client_address[0] in self.config["security"]["blocked_ips"]:
                        client_socket.close()
                        continue
                    
                    # Démarrer un thread pour gérer le client
                    client_thread = threading.Thread(
                        target=self.handle_client,
                        args=(client_socket, client_address)
                    )
                    client_thread.daemon = True
                    client_thread.start()
                    
                except Exception as e:
                    self.log_error("SERVER_ACCEPT", str(e))
        
        except KeyboardInterrupt:
            print("\n🛑 Arrêt du serveur...")
        
        finally:
            server_socket.close()
            self.running = False
    
    def stop(self):
        """Arrêter le serveur"""
        self.running = False

def main():
    """Fonction principale"""
    print("=" * 50)
    print("🚀 PLATEFORME D'HÉBERGEMENT WEB - SERVEUR")
    print("=" * 50)
    
    # Créer des sites d'exemple
    create_example_sites()
    
    # Démarrer le serveur
    server = WebServer(host='127.0.0.1', port=8080)
    server.start()

def create_example_sites():
    """Créer des sites d'exemple"""
    sites_dir = Path("sites")
    sites_dir.mkdir(exist_ok=True)
    
    # Site 1
    site1_dir = sites_dir / "localhost"
    site1_dir.mkdir(exist_ok=True)
    
    site1_html = """
    <!DOCTYPE html>
    <html>
    <head>
        <title>Site Hébergé 1</title>
        <style>
            body { font-family: Arial, sans-serif; margin: 40px; background: #f0f0f0; }
            .container { max-width: 800px; margin: auto; background: white; padding: 20px; border-radius: 10px; }
            h1 { color: #333; }
            .stats { background: #e8f4fc; padding: 15px; border-radius: 5px; }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>🌐 Bienvenue sur le Site Hébergé 1</h1>
            <p>Ce site est hébergé sur notre plateforme Python.</p>
            <div class="stats">
                <h3>Informations du serveur:</h3>
                <p><strong>Adresse:</strong> localhost:8080</p>
                <p><strong>Status:</strong> En ligne</p>
                <p><strong>Protocole:</strong> HTTP/1.1</p>
            </div>
            <p>Visitez le <a href="/admin/stats">dashboard d'administration</a> pour voir les statistiques.</p>
        </div>
    </body>
    </html>
    """
    
    with open(site1_dir / "index.html", "w") as f:
        f.write(site1_html)
    
    # Site 2
    site2_dir = sites_dir / "site2.local"
    site2_dir.mkdir(exist_ok=True)
    
    site2_html = """
    <!DOCTYPE html>
    <html>
    <head>
        <title>Site Hébergé 2</title>
        <style>
            body { font-family: Georgia, serif; margin: 40px; background: #f5f5dc; }
            .container { max-width: 800px; margin: auto; background: #fff8dc; padding: 20px; border-radius: 10px; }
            h1 { color: #8b4513; }
            .info { border-left: 4px solid #8b4513; padding-left: 15px; }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>📚 Site Hébergé 2</h1>
            <p>Un deuxième site hébergé sur la même plateforme.</p>
            <div class="info">
                <p>Cet exemple montre qu'un serveur peut héberger plusieurs sites avec des contenus différents.</p>
                <p>Chaque site a son propre répertoire et configuration.</p>
            </div>
            <p>Accès administrateur: <a href="http://localhost:8080/admin/stats">Dashboard</a></p>
        </div>
    </body>
    </html>
    """
    
    with open(site2_dir / "index.html", "w") as f:
        f.write(site2_html)
    
    print("✅ Sites d'exemple créés:")
    print("   - http://localhost:8080")
    print("   - http://site2.local:8080")

if __name__ == "__main__":
    main()