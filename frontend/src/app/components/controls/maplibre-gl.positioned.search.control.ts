import { Map, IControl } from 'maplibre-gl';
import { environment } from 'src/environments/environment';

/**
 * Control element for searching addresses
 */
export default class PositionedSearchControl implements IControl {

  /** HTML parent element of the control */
  container?: HTMLElement;
  /** List of all search requests */
  requests: number[] = [];
  /** Session key for GeoCoder access */
  sessionKey: string;

  /**
   * Creates instance of PositionedSearchControl with order
   * @param order Position of control in container
   */
  constructor(private order?: number) {
    this.sessionKey = '';
    fetch('https://sg.geodatenzentrum.de/gdz_getSession?bkg_appid=' + environment.bkgAppId + '&domain=' + window.location.hostname)
      .then(res => res.text())
      .then(session => this.sessionKey = session);
  }

  /**
   * Creates html element for control
   * @param map Map to which the control is added
   * @returns HTML container element of the control
   */
  onAdd(map: Map): HTMLElement {
    this.container = document.createElement("div");
    this.container.className = "search-control-wrapper";
    this.container.style.order = String(this.order);

    const topArea = document.createElement("div");
    topArea.className = "maplibregl-ctrl maplibregl-ctrl-group search-control d-flex align-items-center float-none";
    this.container.appendChild(topArea);

    const button = document.createElement("button");
    button.classList.add("border-0");
    button.setAttribute("type", "button");
    button.setAttribute("title", "search control");

    const icon = document.createElement('img');
    icon.src = './assets/magnify.svg';
    icon.alt = "search";
    button.appendChild(icon);
    topArea.appendChild(button);

    const input = document.createElement("input");
    input.placeholder = "Suchen...";
    input.type = 'search control';
    input.className = "border-0 search-input";
    topArea.appendChild(input);

    const resultsArea = document.createElement("div");
    resultsArea.classList.add("results-area");
    this.container.appendChild(resultsArea);

    button.addEventListener('click', () => {
      const expand = topArea.classList.toggle("expanded");
      resultsArea.innerHTML = '';
      resultsArea.classList.remove('expanded');
      if (expand) {
        input.focus();
      } else {
        input.blur();
      }
      input.value = '';
    });

    input.addEventListener('input', (event: any) => {
      const term = event.target.value as string;

      // Debugging-Log: Benutzerinput
      console.log('User Input:', term);

      // Überprüfen, ob die Eingabe länger als 2 Zeichen ist
      if (term.length > 2) {
        console.log('Valid Input Detected. Starting search...');
      }

      resultsArea.innerHTML = '';
      resultsArea.classList.remove("expanded");

      if (term.length > 2) {
        let start = Date.now();
        this.requests.push(start);

        // Nominatim API Call
        fetch(`https://nominatim.openstreetmap.org/search?q=${term}&format=geojson&addressdetails=1`)
          .then(res => res.json())
          .then(out => {
            console.log('Nominatim Response:', out);
            if (this.requests[this.requests.length - 1] === start && topArea.classList.contains("expanded")) {
              this.requests = [];
              resultsArea.innerHTML = '';
              resultsArea.classList.add("expanded");

              out.features.forEach((feature: any) => {
                const suggestion = document.createElement('div');
                suggestion.className = 'result p-2';

                // Haupttext (z. B. Name oder Adresse)
                const main = document.createElement('div');
                main.className = 'fw-bold';
                main.textContent = feature.properties.display_name;

                suggestion.addEventListener('click', () => {
                  resultsArea.innerHTML = '';
                  resultsArea.classList.remove("expanded");
                  topArea.classList.remove('expanded');
                  input.value = '';

                  const [lon, lat] = feature.geometry.coordinates;
                  map.flyTo({
                    center: [lon, lat],
                    zoom: 15,
                  });
                });

                suggestion.appendChild(main);
                resultsArea.appendChild(suggestion);
              });
            }
          })
          .catch(err => {
            console.error('Error fetching from Nominatim API:', err);
            resultsArea.innerHTML = '<div class="error">Fehler beim Abrufen der Daten.</div>';
          });
      }
    });

    return this.container!;
  }

  /**
   * Removes control and container from map
   * @param map Map from which the control is removed
   */
  onRemove(map: Map): void {
    this.container?.parentElement?.removeChild(this.container);
  }
}