import { IControl, Map } from 'maplibre-gl';
import proj4 from 'proj4';

export class GridControl implements IControl {
    private container?: HTMLElement;
    private map?: Map;
    private gridVisible = false;
    private currentSystem: 'utm' | 'mgrs' | 'geo' = 'utm';

    constructor(private options: { order?: number } = {}) {}

    onAdd(map: Map): HTMLElement {
        console.log('Grid control adding to map...');
        this.map = map;
        this.container = document.createElement('div');
        this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group grid-control';

        // Create grid menu container
        const menu = document.createElement('div');
        menu.className = 'grid-menu';
        
        // Add grid toggle button
        const toggleButton = document.createElement('button');
        toggleButton.type = 'button';
        toggleButton.className = 'maplibregl-ctrl-grid';
        toggleButton.innerHTML = '<span class="maplibregl-ctrl-icon">⊞</span>';
        toggleButton.onclick = () => this.toggleGrid();

        // Add system selector
        const select = document.createElement('select');
        select.className = 'grid-system-select';
        select.style.display = 'none'; // Initially hidden
        
        const systems = [
            { value: 'utm', label: 'UTM' },
            { value: 'mgrs', label: 'MGRS' },
            { value: 'geo', label: 'Geographisch' }
        ];

        systems.forEach(system => {
            const option = document.createElement('option');
            option.value = system.value;
            option.text = system.label;
            select.appendChild(option);
        });

        select.onchange = (e) => {
            const target = e.target as HTMLSelectElement;
            this.currentSystem = target.value as 'utm' | 'mgrs' | 'geo';
            if (this.gridVisible) {
                this.updateGrid();
            }
        };

        this.container.appendChild(toggleButton);
        this.container.appendChild(select);

        return this.container;
    }

    onRemove(): void {
        this.container?.remove();
        this.removeGrid();
    }

    private toggleGrid(): void {
        this.gridVisible = !this.gridVisible;
        const select = this.container?.querySelector('.grid-system-select') as HTMLSelectElement;
        
        if (this.gridVisible) {
            select.style.display = 'block';
            this.updateGrid();
        } else {
            select.style.display = 'none';
            this.removeGrid();
        }
    }

    private updateGrid(): void {
        if (!this.map) return;
        
        this.removeGrid();
        
        switch (this.currentSystem) {
            case 'utm':
                this.createUTMGrid();
                break;
            case 'mgrs':
                this.createMGRSGrid();
                break;
            case 'geo':
                this.createGeoGrid();
                break;
        }
    }

    private createUTMGrid(): void {
        if (!this.map) return;
        
        const bounds = this.map.getBounds();
        const center = this.map.getCenter();
        const features = [];
        
        // Calculate UTM zone
        const utmZone = Math.floor((center.lng + 180) / 6) + 1;
        const hemisphere = center.lat >= 0 ? 'N' : 'S';
        const utmProj = `+proj=utm +zone=${utmZone} ${hemisphere === 'S' ? '+south' : ''} +datum=WGS84`;
        
        // Convert bounds to UTM
        const sw = proj4('EPSG:4326', utmProj, [bounds.getWest(), bounds.getSouth()]);
        const ne = proj4('EPSG:4326', utmProj, [bounds.getEast(), bounds.getNorth()]);
        
        const interval = 1000; // 1km grid spacing
        
        // Create vertical lines with labels (Eastings)
        for (let e = Math.floor(sw[0] / interval) * interval; e <= ne[0]; e += interval) {
            const line = [];
            for (let n = sw[1]; n <= ne[1]; n += interval) {
                const [lon, lat] = proj4(utmProj, 'EPSG:4326', [e, n]);
                line.push([lon, lat]);
            }
            
            features.push({
                type: 'Feature' as const,
                properties: {
                    gridtype: 'easting',
                    isLabel: false
                },
                geometry: {
                    type: 'LineString' as const,
                    coordinates: line
                }
            });
            
            // Add easting label
            const [labelLon, labelLat] = proj4(utmProj, 'EPSG:4326', [e, ne[1]]);
            features.push({
                type: 'Feature' as const,
                properties: {
                    gridtype: 'easting',
                    isLabel: true,
                    label: `${Math.round(e)}E`
                },
                geometry: {
                    type: 'Point' as const,
                    coordinates: [labelLon, labelLat]
                }
            });
        }
        
        // Create horizontal lines with labels (Northings)
        for (let n = Math.floor(sw[1] / interval) * interval; n <= ne[1]; n += interval) {
            const line = [];
            for (let e = sw[0]; e <= ne[0]; e += interval) {
                const [lon, lat] = proj4(utmProj, 'EPSG:4326', [e, n]);
                line.push([lon, lat]);
            }
            
            features.push({
                type: 'Feature' as const,
                properties: {
                    gridtype: 'northing',
                    isLabel: false
                },
                geometry: {
                    type: 'LineString' as const,
                    coordinates: line
                }
            });
            
            // Add northing label
            const [labelLon, labelLat] = proj4(utmProj, 'EPSG:4326', [sw[0], n]);
            features.push({
                type: 'Feature' as const,
                properties: {
                    gridtype: 'northing',
                    isLabel: true,
                    label: `${Math.round(n)}N`
                },
                geometry: {
                    type: 'Point' as const,
                    coordinates: [labelLon, labelLat]
                }
            });
        }

        // Add UTM zone label
        features.push({
            type: 'Feature' as const,
            properties: {
                gridtype: 'zone',
                isLabel: true,
                label: `UTM ${utmZone}${hemisphere}`
            },
            geometry: {
                type: 'Point' as const,
                coordinates: [bounds.getWest(), bounds.getNorth()]
            }
        });

        // Add source and layers
        this.addGridLayers(features);
    }

    private createMGRSGrid(): void {
        if (!this.map) return;
        
        const bounds = this.map.getBounds();
        const center = this.map.getCenter();
        const features = [];
        
        // Calculate UTM zone (MGRS base)
        const utmZone = Math.floor((center.lng + 180) / 6) + 1;
        const hemisphere = center.lat >= 0 ? 'N' : 'S';
        const utmProj = `+proj=utm +zone=${utmZone} ${hemisphere === 'S' ? '+south' : ''} +datum=WGS84`;
        
        const interval = 100000; // 100km for MGRS grid squares
        
        // Similar grid creation as UTM but with 100km squares
        // ... UTM grid code with interval = 100000
        
        // Add MGRS square identifiers
        const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        const latBand = letters[Math.floor((center.lat + 80) / 8)];
        const easting100k = letters[Math.floor(center.lng % 24)];
        const northing100k = letters[Math.floor(center.lat % 20)];
        
        features.push({
            type: 'Feature' as const,
            properties: {
                gridtype: 'mgrs',
                isLabel: true,
                label: `${utmZone}${latBand} ${easting100k}${northing100k}`
            },
            geometry: {
                type: 'Point' as const,
                coordinates: [bounds.getWest(), bounds.getNorth()]
            }
        });

        // Add source and layers
        this.addGridLayers(features);
    }

    private createGeoGrid(): void {
        if (!this.map) return;
        
        const bounds = this.map.getBounds();
        const features = [];
        
        // Create lines and labels for longitude (meridians)
        for (let lng = Math.floor(bounds.getWest()); lng <= Math.ceil(bounds.getEast()); lng++) {
            // Line feature
            features.push({
                type: 'Feature' as const,
                properties: { 
                    gridtype: 'meridian',
                    value: lng,
                    isLabel: false
                },
                geometry: {
                    type: 'LineString' as const,
                    coordinates: [[lng, bounds.getSouth()], [lng, bounds.getNorth()]]
                }
            });
            
            // Label feature
            features.push({
                type: 'Feature' as const,
                properties: {
                    gridtype: 'meridian',
                    value: lng,
                    isLabel: true,
                    label: `${Math.abs(lng)}°${lng >= 0 ? 'E' : 'W'}`
                },
                geometry: {
                    type: 'Point' as const,
                    coordinates: [lng, bounds.getNorth()]
                }
            });
        }

        // Create lines and labels for latitude (parallels)
        for (let lat = Math.floor(bounds.getSouth()); lat <= Math.ceil(bounds.getNorth()); lat++) {
            // Line feature
            features.push({
                type: 'Feature' as const,
                properties: { 
                    gridtype: 'parallel',
                    value: lat,
                    isLabel: false
                },
                geometry: {
                    type: 'LineString' as const,
                    coordinates: [[bounds.getWest(), lat], [bounds.getEast(), lat]]
                }
            });
            
            // Label feature
            features.push({
                type: 'Feature' as const,
                properties: {
                    gridtype: 'parallel',
                    value: lat,
                    isLabel: true,
                    label: `${Math.abs(lat)}°${lat >= 0 ? 'N' : 'S'}`
                },
                geometry: {
                    type: 'Point' as const,
                    coordinates: [bounds.getWest(), lat]
                }
            });
        }

        // Add source with both lines and labels
        this.map.addSource('grid-source', {
            type: 'geojson',
            data: {
                type: 'FeatureCollection',
                features: features
            }
        });

        // Add line layer
        this.map.addLayer({
            id: 'grid-lines',
            type: 'line',
            source: 'grid-source',
            filter: ['!', ['get', 'isLabel']],
            paint: {
                'line-color': '#000000',
                'line-opacity': 0.3,
                'line-width': 1
            }
        });

        // Add label layer
        this.map.addLayer({
            id: 'grid-labels',
            type: 'symbol',
            source: 'grid-source',
            filter: ['==', ['get', 'isLabel'], true],
            layout: {
                'text-field': ['get', 'label'],
                'text-size': 12,
                'text-anchor': 'top-left',
                'text-offset': [0.2, 0.2],
                'text-allow-overlap': false
            },
            paint: {
                'text-color': '#000000',
                'text-halo-color': '#ffffff',
                'text-halo-width': 2
            }
        });
    }

    private removeGrid(): void {
        if (!this.map) return;

        if (this.map.getLayer('grid-labels')) {
            this.map.removeLayer('grid-labels');
        }
        if (this.map.getLayer('grid-lines')) {
            this.map.removeLayer('grid-lines');
        }
        if (this.map.getSource('grid-source')) {
            this.map.removeSource('grid-source');
        }
    }

    private addGridLayers(features: any[]): void {
        this.map?.addSource('grid-source', {
            type: 'geojson',
            data: {
                type: 'FeatureCollection',
                features: features
            }
        });

        this.map?.addLayer({
            id: 'grid-lines',
            type: 'line',
            source: 'grid-source',
            filter: ['!', ['get', 'isLabel']],
            paint: {
                'line-color': '#000000',
                'line-opacity': 0.3,
                'line-width': 1
            }
        });

        this.map?.addLayer({
            id: 'grid-labels',
            type: 'symbol',
            source: 'grid-source',
            filter: ['==', ['get', 'isLabel'], true],
            layout: {
                'text-field': ['get', 'label'],
                'text-size': 12,
                'text-anchor': 'top-left',
                'text-offset': [0.2, 0.2],
                'text-allow-overlap': false
            },
            paint: {
                'text-color': '#000000',
                'text-halo-color': '#ffffff',
                'text-halo-width': 2
            }
        });
    }
}