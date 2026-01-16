#!/usr/bin/env python3
"""
Serveur DNS local pour la résolution de noms
Fonctionnalités: Résolution DNS, Cache local, Gestion multi-domaines
"""

import socket
import threading
import time
from datetime import datetime
import json

class LocalDNSServer:
    def __init__(self, host='127.0.0.1', port=5353):
        self.host = host
        self.port = port
        self.running = False
        self.dns_records = {
            'localhost': '127.0.0.1',
            'site1.local': '127.0.0.1',
            'site2.local': '127.0.0.1',
            'www.monsite.com': '127.0.0.1',
            'admin.plateforme': '127.0.0.1'
        }
        self.query_log = []
        self.cache = {}
        self.cache_ttl = 300  # 5 minutes
        
        print(f"🌍 Serveur DNS initialisé sur {host}:{port}")
    
    def resolve_domain(self, domain):
        """Résoudre un nom de domaine"""
        domain = domain.lower().strip()
        
        # Vérifier le cache
        if domain in self.cache:
            cache_time, ip = self.cache[domain]
            if time.time() - cache_time < self.cache_ttl:
                return ip
        
        # Résolution locale
        if domain in self.dns_records:
            ip = self.dns_records[domain]
            self.cache[domain] = (time.time(), ip)
            return ip
        
        # Fallback: résolution système
        try:
            ip = socket.gethostbyname(domain)
            self.cache[domain] = (time.time(), ip)
            return ip
        except:
            return '127.0.0.1'  # Fallback local
    
    def log_query(self, client_ip, domain, result):
        """Journaliser une requête DNS"""
        log_entry = {
            "timestamp": datetime.now().isoformat(),
            "client_ip": client_ip,
            "domain": domain,
            "result": result,
            "type": "A"
        }
        
        self.query_log.append(log_entry)
        
        # Limiter la taille du journal
        if len(self.query_log) > 1000:
            self.query_log = self.query_log[-1000:]
        
        # Afficher dans la console (optionnel)
        print(f"📡 DNS: {domain} -> {result}")
    
    def handle_dns_query(self, data, client_address):
        """Gérer une requête DNS simplifiée"""
        try:
            # Extraire le domaine (simplification pour l'exemple)
            # Dans un vrai serveur DNS, il faudrait parser le format DNS
            domain = data.decode('utf-8', errors='ignore').strip()
            
            # Résoudre
            ip = self.resolve_domain(domain)
            
            # Journaliser
            self.log_query(client_address[0], domain, ip)
            
            # Retourner l'IP
            return ip.encode('utf-8')
        
        except Exception as e:
            print(f"❌ Erreur DNS: {e}")
            return b'127.0.0.1'
    
    def start(self):
        """Démarrer le serveur DNS"""
        self.running = True
        
        # Créer le socket UDP pour DNS
        dns_socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        dns_socket.bind((self.host, self.port))
        
        print(f"🔍 Serveur DNS démarré sur udp://{self.host}:{self.port}")
        
        try:
            while self.running:
                data, client_address = dns_socket.recvfrom(512)
                
                # Démarrer un thread pour traiter la requête
                thread = threading.Thread(
                    target=self.process_dns_request,
                    args=(dns_socket, data, client_address)
                )
                thread.daemon = True
                thread.start()
        
        except KeyboardInterrupt:
            print("\n🛑 Arrêt du serveur DNS...")
        
        finally:
            dns_socket.close()
            self.running = False
    
    def process_dns_request(self, sock, data, client_address):
        """Traiter une requête DNS dans un thread séparé"""
        response = self.handle_dns_query(data, client_address)
        sock.sendto(response, client_address)
    
    def get_stats(self):
        """Obtenir les statistiques DNS"""
        return {
            "status": "running" if self.running else "stopped",
            "records_count": len(self.dns_records),
            "cache_size": len(self.cache),
            "total_queries": len(self.query_log),
            "recent_queries": self.query_log[-20:] if self.query_log else []
        }

def main():
    """Fonction principale du serveur DNS"""
    print("=" * 50)
    print("🔍 SERVEUR DNS LOCAL")
    print("=" * 50)
    
    dns_server = LocalDNSServer()
    dns_server.start()

if __name__ == "__main__":
    main()