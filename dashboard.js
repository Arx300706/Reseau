/**
 * Dashboard de contrôle pour la plateforme d'hébergement
 * Gère l'interface utilisateur et la communication avec le serveur
 */

class Dashboard {
    constructor() {
        this.serverUrl = 'http://localhost:8080';
        this.statsInterval = null;
        this.currentLogType = 'access';
        this.selectedFiles = [];
        
        this.init();
    }
    
    init() {
        // Initialiser les événements
        this.bindEvents();
        
        // Charger les données initiales
        this.loadServerStats();
        this.loadSites();
        this.loadDNSRecords();
        
        // Démarrer le rafraîchissement automatique
        this.startAutoRefresh();
        
        console.log('Dashboard initialisé');
    }
    
    bindEvents() {
        // Navigation
        document.querySelectorAll('.nav-menu a').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const targetId = link.getAttribute('href').substring(1);
                this.switchSection(targetId);
            });
        });
        
        // Boutons
        document.getElementById('refreshBtn').addEventListener('click', () => this.refreshAll());
        document.getElementById('addSiteBtn').addEventListener('click', () => this.showAddSiteModal());
        document.getElementById('scanSitesBtn').addEventListener('click', () => this.scanSites());
        document.getElementById('clearLogsBtn').addEventListener('click', () => this.clearLogs());
        document.getElementById('addDnsBtn').addEventListener('click', () => this.addDNSRecord());
        document.getElementById('blockIpBtn').addEventListener('click', () => this.blockIP());
        document.getElementById('startUploadBtn').addEventListener('click', () => this.uploadFiles());
        
        // Filtres
        document.getElementById('logType').addEventListener('change', (e) => {
            this.currentLogType = e.target.value;
            this.loadLogs();
        });
        
        document.getElementById('logLimit').addEventListener('change', () => this.loadLogs());
        
        // Upload de fichiers
        const uploadArea = document.getElementById('uploadArea');
        const fileInput = document.getElementById('fileInput');
        const browseBtn = document.getElementById('browseFilesBtn');
        
        browseBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        
        // Drag and drop
        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.classList.add('drag-over');
        });
        
        uploadArea.addEventListener('dragleave', () => {
            uploadArea.classList.remove('drag-over');
        });
        
        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.classList.remove('drag-over');
            this.handleFileDrop(e.dataTransfer.files);
        });
        
        // Modal
        document.querySelectorAll('.modal-close').forEach(btn => {
            btn.addEventListener('click', () => this.closeModal());
        });
        
        document.getElementById('submitSiteBtn').addEventListener('click', () => this.addSite());
        
        // Fermer le modal en cliquant en dehors
        document.querySelector('.modal').addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.closeModal();
            }
        });
    }
    
    switchSection(sectionId) {
        // Mettre à jour la navigation
        document.querySelectorAll('.nav-menu li').forEach(item => {
            item.classList.remove('active');
        });
        
        document.querySelector(`.nav-menu a[href="#${sectionId}"]`).parentElement.classList.add('active');
        
        // Afficher la section
        document.querySelectorAll('.content-section').forEach(section => {
            section.classList.remove('active');
        });
        
        document.getElementById(sectionId).classList.add('active');
        
        // Charger les données spécifiques à la section
        switch(sectionId) {
            case 'logs':
                this.loadLogs();
                break;
            case 'dns':
                this.loadDNSRecords();
                break;
            case 'security':
                this.loadSecurityInfo();
                break;
        }
    }
    
    async loadServerStats() {
        try {
            const response = await fetch(`${this.serverUrl}/admin/stats`);
            const stats = await response.json();
            
            // Mettre à jour l'UI
            this.updateStatsUI(stats);
            
        } catch (error) {
            console.error('Erreur lors du chargement des statistiques:', error);
            this.showError('Impossible de charger les statistiques du serveur');
        }
    }
    
    updateStatsUI(stats) {
        // Mettre à jour les éléments de l'interface
        document.getElementById('activeConnections').textContent = stats.active_connections;
        document.getElementById('sitesCount').textContent = Object.keys(stats.sites).length;
        document.getElementById('totalRequests').textContent = stats.total_requests;
        document.getElementById('memoryUsage').textContent = stats.memory_usage;
        
        // Calculer les erreurs récentes
        const errorCount = stats.recent_errors ? stats.recent_errors.length : 0;
        document.getElementById('errorCount').textContent = errorCount;
        
        // Mettre à jour l'uptime
        if (stats.uptime) {
            document.getElementById('uptime').textContent = this.formatUptime(stats.uptime);
        }
        
        // Mettre à jour le graphique d'activité
        this.updateActivityChart(stats.recent_access);
    }
    
    async loadSites() {
        try {
            const response = await fetch(`${this.serverUrl}/admin/stats`);
            const stats = await response.json();
            
            const tbody = document.getElementById('sitesTableBody');
            tbody.innerHTML = '';
            
            if (!stats.sites || Object.keys(stats.sites).length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="empty-state">
                            Aucun site hébergé
                        </td>
                    </tr>
                `;
                return;
            }
            
            // Utiliser le template pour chaque site
            const template = document.getElementById('siteRowTemplate');
            
            Object.entries(stats.sites).forEach(([siteName, siteData]) => {
                const clone = template.content.cloneNode(true);
                const row = clone.querySelector('tr');
                
                row.querySelector('.site-name').textContent = siteName;
                row.querySelector('.site-path').textContent = siteData.path;
                row.querySelector('.site-visits').textContent = siteData.visits || 0;
                
                if (siteData.last_accessed) {
                    row.querySelector('.site-last-access').textContent = 
                        new Date(siteData.last_accessed).toLocaleString();
                }
                
                const statusBadge = row.querySelector('.status-badge');
                if (siteData.enabled) {
                    statusBadge.textContent = 'Actif';
                    statusBadge.className = 'status-badge open';
                } else {
                    statusBadge.textContent = 'Inactif';
                    statusBadge.className = 'status-badge closed';
                }
                
                // Bouton pour voir le site
                row.querySelector('.view-site').addEventListener('click', () => {
                    window.open(`http://${siteName}:8080`, '_blank');
                });
                
                tbody.appendChild(clone);
            });
            
        } catch (error) {
            console.error('Erreur lors du chargement des sites:', error);
        }
    }
    
    async loadLogs() {
        try {
            const response = await fetch(`${this.serverUrl}/admin/stats`);
            const stats = await response.json();
            
            const logEntries = document.getElementById('logEntries');
            logEntries.innerHTML = '';
            
            let logs = [];
            if (this.currentLogType === 'access' && stats.recent_access) {
                logs = stats.recent_access;
            } else if (this.currentLogType === 'error' && stats.recent_errors) {
                logs = stats.recent_errors;
            }
            
            const limit = parseInt(document.getElementById('logLimit').value);
            const limitedLogs = logs.slice(-limit);
            
            if (limitedLogs.length === 0) {
                logEntries.innerHTML = `
                    <div class="empty-state">
                        Aucune entrée de journal disponible
                    </div>
                `;
                return;
            }
            
            // Utiliser le template pour chaque entrée
            const template = document.getElementById('logEntryTemplate');
            
            limitedLogs.forEach(log => {
                const clone = template.content.cloneNode(true);
                const entry = clone.querySelector('.log-entry');
                
                entry.querySelector('.log-timestamp').textContent = 
                    new Date(log.timestamp).toLocaleString();
                
                if (this.currentLogType === 'access') {
                    entry.querySelector('.log-ip').textContent = log.client_ip;
                    entry.querySelector('.log-method').textContent = log.method;
                    entry.querySelector('.log-path').textContent = log.path;
                    
                    const statusSpan = entry.querySelector('.log-status');
                    statusSpan.textContent = log.status_code;
                    statusSpan.setAttribute('data-status', log.status_code);
                    
                    if (log.user_agent) {
                        entry.querySelector('.log-content').innerHTML += 
                            `<small>${log.user_agent}</small>`;
                    }
                } else {
                    entry.querySelector('.log-content').innerHTML = `
                        <strong>${log.type}:</strong> ${log.message}
                        ${log.client_ip ? `<br><small>IP: ${log.client_ip}</small>` : ''}
                    `;
                }
                
                logEntries.appendChild(clone);
            });
            
        } catch (error) {
            console.error('Erreur lors du chargement des journaux:', error);
        }
    }
    
    async loadDNSRecords() {
        try {
            // Simuler des données DNS
            const dnsRecords = {
                'localhost': '127.0.0.1',
                'site1.local': '127.0.0.1',
                'site2.local': '127.0.0.1',
                'admin.plateforme': '127.0.0.1'
            };
            
            const tbody = document.getElementById('dnsTableBody');
            tbody.innerHTML = '';
            
            Object.entries(dnsRecords).forEach(([domain, ip]) => {
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td>${domain}</td>
                    <td>${ip}</td>
                    <td>${new Date().toLocaleString()}</td>
                    <td>
                        <button class="btn-icon delete-dns" title="Supprimer">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                `;
                
                tbody.appendChild(row);
            });
            
            // Mettre à jour les statistiques DNS
            document.getElementById('dnsRecordsCount').textContent = Object.keys(dnsRecords).length;
            document.getElementById('dnsCacheSize').textContent = '4'; // Simulé
            document.getElementById('dnsTotalQueries').textContent = '24'; // Simulé
            
        } catch (error) {
            console.error('Erreur lors du chargement des enregistrements DNS:', error);
        }
    }
    
    async loadSecurityInfo() {
        // Simuler les données de sécurité
        const blockedIPs = ['192.168.1.100', '10.0.0.5'];
        
        const list = document.getElementById('blockedIpsList');
        list.innerHTML = '';
        
        if (blockedIPs.length === 0) {
            list.innerHTML = '<p class="empty-state">Aucune IP bloquée</p>';
        } else {
            blockedIPs.forEach(ip => {
                const div = document.createElement('div');
                div.className = 'blocked-ip-item';
                div.innerHTML = `
                    ${ip}
                    <button class="btn-icon unblock-ip" title="Débloquer">
                        <i class="fas fa-unlock"></i>
                    </button>
                `;
                list.appendChild(div);
            });
        }
    }
    
    updateActivityChart(activityData) {
        // Simuler un graphique avec Chart.js
        const canvas = document.getElementById('activityChart');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        // Données simulées pour le graphique
        const labels = [];
        const data = [];
        
        for (let i = 0; i < 24; i++) {
            labels.push(`${i}h`);
            data.push(Math.floor(Math.random() * 50) + 10);
        }
        
        // Créer le graphique
        if (window.myChart) {
            window.myChart.destroy();
        }
        
        window.myChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Requêtes par heure',
                    data: data,
                    borderColor: '#3498db',
                    backgroundColor: 'rgba(52, 152, 219, 0.1)',
                    borderWidth: 2,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        display: true
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: 'Nombre de requêtes'
                        }
                    },
                    x: {
                        title: {
                            display: true,
                            text: 'Heure'
                        }
                    }
                }
            }
        });
    }
    
    showAddSiteModal() {
        document.getElementById('addSiteModal').classList.add('active');
    }
    
    closeModal() {
        document.getElementById('addSiteModal').classList.remove('active');
    }
    
    async addSite() {
        const siteName = document.getElementById('siteName').value;
        const sitePath = document.getElementById('sitePath').value;
        const defaultFile = document.getElementById('defaultFile').value;
        const enabled = document.getElementById('siteEnabled').checked;
        
        if (!siteName || !sitePath) {
            this.showError('Veuillez remplir tous les champs obligatoires');
            return;
        }
        
        try {
            // Simuler l'ajout d'un site
            console.log('Ajout du site:', { siteName, sitePath, defaultFile, enabled });
            
            // Créer le répertoire
            await fetch(`${this.serverUrl}/admin/create-site`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: siteName,
                    path: sitePath,
                    default_file: defaultFile,
                    enabled: enabled
                })
            });
            
            this.showSuccess('Site ajouté avec succès!');
            this.closeModal();
            this.loadSites();
            
        } catch (error) {
            console.error('Erreur lors de l\'ajout du site:', error);
            this.showError('Erreur lors de l\'ajout du site');
        }
    }
    
    async scanSites() {
        try {
            // Simuler le scan des sites
            console.log('Scan des sites en cours...');
            
            // Recharger les statistiques
            await this.loadServerStats();
            await this.loadSites();
            
            this.showSuccess('Scan des sites terminé!');
            
        } catch (error) {
            console.error('Erreur lors du scan des sites:', error);
            this.showError('Erreur lors du scan des sites');
        }
    }
    
    async clearLogs() {
        if (confirm('Voulez-vous vraiment effacer tous les journaux?')) {
            try {
                // Simuler l'effacement des journaux
                console.log('Effacement des journaux...');
                
                // Recharger les journaux
                this.loadLogs();
                
                this.showSuccess('Journaux effacés avec succès!');
                
            } catch (error) {
                console.error('Erreur lors de l\'effacement des journaux:', error);
                this.showError('Erreur lors de l\'effacement des journaux');
            }
        }
    }
    
    async addDNSRecord() {
        const domain = document.getElementById('dnsDomain').value;
        const ip = document.getElementById('dnsIp').value;
        
        if (!domain || !ip) {
            this.showError('Veuillez remplir tous les champs');
            return;
        }
        
        // Validation simple de l'IP
        if (!this.isValidIP(ip)) {
            this.showError('Adresse IP invalide');
            return;
        }
        
        try {
            // Simuler l'ajout DNS
            console.log('Ajout DNS:', domain, '->', ip);
            
            // Recharger les enregistrements DNS
            this.loadDNSRecords();
            
            // Réinitialiser les champs
            document.getElementById('dnsDomain').value = '';
            document.getElementById('dnsIp').value = '127.0.0.1';
            
            this.showSuccess('Enregistrement DNS ajouté avec succès!');
            
        } catch (error) {
            console.error('Erreur lors de l\'ajout DNS:', error);
            this.showError('Erreur lors de l\'ajout DNS');
        }
    }
    
    async blockIP() {
        const ip = document.getElementById('ipToBlock').value;
        
        if (!ip || !this.isValidIP(ip)) {
            this.showError('Adresse IP invalide');
            return;
        }
        
        try {
            // Simuler le blocage d'IP
            console.log('Blocage de l\'IP:', ip);
            
            // Recharger les informations de sécurité
            this.loadSecurityInfo();
            
            // Réinitialiser le champ
            document.getElementById('ipToBlock').value = '';
            
            this.showSuccess(`IP ${ip} bloquée avec succès!`);
            
        } catch (error) {
            console.error('Erreur lors du blocage de l\'IP:', error);
            this.showError('Erreur lors du blocage de l\'IP');
        }
    }
    
    handleFileSelect(event) {
        this.selectedFiles = Array.from(event.target.files);
        this.updateUploadQueue();
    }
    
    handleFileDrop(files) {
        this.selectedFiles = Array.from(files);
        this.updateUploadQueue();
    }
    
    updateUploadQueue() {
        const queue = document.getElementById('uploadQueue');
        const emptyDiv = queue.querySelector('.queue-empty');
        
        if (this.selectedFiles.length === 0) {
            emptyDiv.style.display = 'block';
            document.getElementById('startUploadBtn').disabled = true;
            return;
        }
        
        emptyDiv.style.display = 'none';
        document.getElementById('startUploadBtn').disabled = false;
        
        // Afficher les fichiers dans la file d'attente
        const fileList = queue.querySelector('.file-list') || document.createElement('div');
        fileList.className = 'file-list';
        fileList.innerHTML = '';
        
        this.selectedFiles.forEach((file, index) => {
            const div = document.createElement('div');
            div.className = 'file-item';
            div.innerHTML = `
                <i class="fas fa-file"></i>
                <span>${file.name} (${this.formatFileSize(file.size)})</span>
                <button class="btn-icon remove-file" data-index="${index}">
                    <i class="fas fa-times"></i>
                </button>
            `;
            fileList.appendChild(div);
        });
        
        if (!queue.contains(fileList)) {
            queue.appendChild(fileList);
        }
        
        // Ajouter les événements pour supprimer des fichiers
        fileList.querySelectorAll('.remove-file').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.target.closest('.remove-file').getAttribute('data-index'));
                this.selectedFiles.splice(index, 1);
                this.updateUploadQueue();
            });
        });
    }
    
    async uploadFiles() {
        if (this.selectedFiles.length === 0) {
            this.showError('Aucun fichier sélectionné');
            return;
        }
        
        const targetSite = document.getElementById('targetSite').value;
        const uploadPath = document.getElementById('uploadPath').value || '/';
        
        try {
            // Simuler l'upload
            console.log('Upload vers:', targetSite, uploadPath);
            
            // Pour chaque fichier
            for (const file of this.selectedFiles) {
                const formData = new FormData();
                formData.append('file', file);
                formData.append('path', uploadPath);
                formData.append('site', targetSite);
                
                // Envoyer au serveur
                await fetch(`${this.serverUrl}/admin/upload`, {
                    method: 'POST',
                    body: formData
                });
            }
            
            this.showSuccess('Fichiers uploadés avec succès!');
            this.selectedFiles = [];
            this.updateUploadQueue();
            
        } catch (error) {
            console.error('Erreur lors de l\'upload:', error);
            this.showError('Erreur lors de l\'upload des fichiers');
        }
    }
    
    refreshAll() {
        this.loadServerStats();
        this.loadSites();
        this.loadLogs();
        this.loadDNSRecords();
        this.loadSecurityInfo();
        
        this.showSuccess('Données rafraîchies avec succès!');
    }
    
    startAutoRefresh() {
        // Rafraîchir les statistiques toutes les 30 secondes
        this.statsInterval = setInterval(() => {
            this.loadServerStats();
        }, 30000);
    }
    
    // Méthodes utilitaires
    formatUptime(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        
        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    
    formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }
    
    isValidIP(ip) {
        const pattern = /^(\d{1,3}\.){3}\d{1,3}$/;
        return pattern.test(ip);
    }
    
    showSuccess(message) {
        this.showNotification(message, 'success');
    }
    
    showError(message) {
        this.showNotification(message, 'error');
    }
    
    showNotification(message, type = 'info') {
        // Créer une notification temporaire
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 20px;
            background: ${type === 'success' ? '#27ae60' : '#e74c3c'};
            color: white;
            border-radius: 6px;
            z-index: 10000;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
        `;
        
        document.body.appendChild(notification);
        
        // Supprimer après 3 secondes
        setTimeout(() => {
            notification.style.opacity = '0';
            notification.style.transition = 'opacity 0.3s';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// Initialiser le dashboard quand la page est chargée
document.addEventListener('DOMContentLoaded', () => {
    new Dashboard();
});