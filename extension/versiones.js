// Lo que cambia entre GNOME 45 y 51. Se pregunta por la función, no por el número.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Workspace} from 'resource:///org/gnome/shell/ui/workspace.js';
import {WorkspaceThumbnail} from 'resource:///org/gnome/shell/ui/workspaceThumbnail.js';

// Un actor recortado por la gráfica. `receta()` da las declaraciones y el código.
// GNOME 51 cambió Shell.GLSLEffect por Clutter.ShaderEffect.
export const Recorte = GObject.registerClass({GTypeName: 'SkeneRecorte'}, Shell.GLSLEffect
    ? class Recorte extends Shell.GLSLEffect {
        vfunc_build_pipeline() {
            this.add_glsl_snippet((Cogl.SnippetHook ?? Shell.SnippetHook).FRAGMENT,
                ...this.receta(), false);
        }

        medir(valores) {
            for (const [nombre, v] of Object.entries(valores)) {
                const lista = [v].flat();
                this.set_uniform_float(this.get_uniform_location(nombre), lista.length, lista);
            }
            this.queue_repaint();
        }
    }
    : class Recorte extends Clutter.ShaderEffect {
        vfunc_get_static_snippet() {
            return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, ...this.receta());
        }

        medir(valores) {
            for (const [nombre, v] of Object.entries(valores)) {
                const lista = [v].flat();
                this.set_uniform_float(nombre, lista.length, lista);
            }
            this.queue_repaint();
        }
    });

export const HIJO_NUEVO = GObject.signal_lookup('child-added', Clutter.Actor)
    ? 'child-added' : 'actor-added';

const CAMBIA_TIPO = 'set_type' in Meta.Window.prototype;

export const maximizada = v => v.is_maximized?.() ?? v.get_maximized() === Meta.MaximizeFlags.BOTH;

export const rastreador = () => global.backend.get_cursor_tracker?.() ??
    Meta.CursorTracker.get_for_display(global.display);

// Hasta GStreamer 1.22 (GNOME 45) la ventana de un video no dice de quién es: se
// pregunta al proceso, que lleva el nombre entre sus argumentos.
export function videoSinClase(v, nombre) {
    if (v.get_wm_class() || v.get_title() !== 'OpenGL Renderer')
        return false;
    try {
        const [, bytes] = GLib.file_get_contents(`/proc/${v.get_pid()}/cmdline`);
        return new TextDecoder().decode(bytes).split('\0').includes(nombre);
    } catch {
        return false;
    }
}

// Otro programa puede tener ya el teclado para él solo.
export const negado = permiso => permiso.is_revoked?.() ??
    permiso.get_seat_state() === Clutter.GrabState.NONE;

export function ponerTipo(v, tipo) {
    if (CAMBIA_TIPO && v.get_window_type() !== tipo)
        v.set_type(tipo);
}

// Píxeles RGB sin relleno entre filas.
export function pintarBytes(contenido, {bytes, ancho, alto}) {
    const todo = [bytes, Cogl.PixelFormat.RGB_888, ancho, alto, ancho * 3];
    if (contenido.set_bytes.length > 5)
        todo.unshift(global.stage.context.get_backend().get_cogl_context());
    contenido.set_bytes(...todo);
}

// Desde GNOME 49 basta con volverla «de escritorio». Antes hay que sacarla a mano
// de Actividades, de Alt+Tab y del dock.
export function disimular(inyecciones, esMia) {
    if (CAMBIA_TIPO)
        return;
    for (const clase of [Workspace, WorkspaceThumbnail]) {
        inyecciones.overrideMethod(clase.prototype, '_isOverviewWindow', original =>
            function (v) {
                return !esMia(v.meta_window ?? v) && original.call(this, v);
            });
    }
    inyecciones.overrideMethod(Meta.Display.prototype, 'get_tab_list', original =>
        function (...args) {
            return original.apply(this, args).filter(v => !esMia(v));
        });
    inyecciones.overrideMethod(Shell.App.prototype, 'get_windows', original =>
        function () {
            return original.call(this).filter(v => !esMia(v));
        });
    inyecciones.overrideMethod(Shell.AppSystem.prototype, 'get_running', original =>
        function () {
            return original.call(this).filter(a => a.get_windows().length);
        });
}
