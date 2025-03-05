export interface RouteData {
    start_point: string;
    way_point: string;
    end_point: string;
    max_weight: number;
    max_height: number;
    max_width: number;
  }
  
  export interface RouteResponse {
    location_start: [number, number];
    location_end: [number, number];
    way_point?: [number, number];
    main: [number, number][];
    alt: [number, number][];
    blocked_objects?: any[]; // Objekte, die die Route blockieren
    show_objects?: any[];    // Objekte entlang der Route
  }